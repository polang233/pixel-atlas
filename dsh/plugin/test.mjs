import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import pkg from './package.json' with { type: 'json' };

test('DSH web package and host entry', async () => {
  assert.equal(pkg.dsh.client.platform, 'web');
  assert.deepEqual(pkg.dsh.client.inject, ['@deepseek-ai/dsh-client-ui-slots']);
  const patch = readFileSync(new URL(pkg.dsh.bundle.patch, import.meta.url), 'utf8');
  assert.ok(pkg.files.includes(pkg.dsh.bundle.patch.slice(2)));
  assert.ok(patch.includes('name: ' + pkg.name));
  assert.equal(pkg.main, pkg.exports['.']);
  (await import(pkg.main)).apply();
});

function mount(lang) {
  let module, state, opened;
  const window = { __ModuleLoader__: { load(m) { module = m; } },
    open(...args) { opened = args; } };
  const source = readFileSync(new URL(pkg.exports['./client'], import.meta.url), 'utf8');
  runInNewContext(source, { window, document: { documentElement: { lang } }, URL, URLSearchParams });
  assert.equal(module.id, pkg.name);
  const plugin = module.factory(name => {
    assert.equal(name, 'react');
    return {
      createElement: (tag, props, ...children) => ({ tag, props, children }),
      useState: init => [state ??= init(), value => { state = value; }]
    };
  });
  assert.deepEqual([...plugin.inject], ['slots']);
  const entries = {};
  plugin.apply({ slots: {
    inject(name, callback) { callback(); assert.ok(entries[name]); },
    register(options, component) { entries[options.name] = { options, component }; }
  } });
  assert.equal(entries.main.options.key, entries['sidebar.panellist'].options.id);
  function flatten(node) {
    return node?.tag ? [node, ...node.children.flatMap(flatten)] : [];
  }
  return {
    nodes: tag => flatten(entries.main.component()).filter(n => n.tag === tag),
    submit(value) {
      let prevented = false;
      this.nodes('form')[0].props.onSubmit({
        preventDefault() { prevented = true; }, currentTarget: { elements: { q: { value } } }
      });
      assert.ok(prevented);
      assert.deepEqual(opened.slice(1), ['_blank', 'noopener,noreferrer']);
      return opened[0];
    }
  };
}

for (const [lang, prefix, samples] of [
  ['en', '/en/', ['Dungeon chest', 'Abandoned mine', 'Slime', 'Longsword']],
  ['zh-CN', '/', ['地牢宝箱', '废弃矿洞', '史莱姆', '长剑']]
]) {
  test(lang + ' home, examples and search', () => {
    const panel = mount(lang);
    const home = 'https://pixelatlas.org' + prefix;
    const explore = home + 'explore/';
    assert.equal(panel.nodes('img').length, 4);
    for (const { props } of panel.nodes('img')) {
      const png = Buffer.from(props.src.split(',')[1], 'base64');
      assert.deepEqual([png.readUInt32BE(16), png.readUInt32BE(20)], [80, 16]);
    }
    const links = panel.nodes('a').map(n => n.props.href);
    assert.deepEqual(links, [...samples.map((q, i) => explore + '?' + new URLSearchParams({
        q, ...(i === 1 ? { kit: '1' } : {}), utm_source: 'dsh'
    })), home + '?utm_source=dsh']);
    assert.equal(panel.submit('  '), explore + '?utm_source=dsh');
    const query = '蓝蘑菇 & sword+#?%';
    const url = new URL(panel.submit(' ' + query + ' '));
    assert.equal(url.origin + url.pathname, explore);
    assert.deepEqual([...url.searchParams], [['q', query], ['utm_source','dsh']]);
    assert.equal(url.hash, '');
    panel.nodes('button')[0].props.onClick();
    assert.equal(panel.submit('cat'), 'https://pixelatlas.org' +
      (prefix === '/' ? '/en/' : '/') + 'explore/?q=cat&utm_source=dsh');
  });
}
