window.__ModuleLoader__.load({
  id: 'dsh-pixel-atlas',
  factory(require) {
    const { createElement: h, useState } = require('react');
    const id = 'dsh-pixel-atlas';
    const row = { display: 'flex', gap: 12, flexWrap: 'wrap', alignItems: 'center' };
    const control = {
      font: 'inherit', color: 'inherit', background: 'transparent',
      border: '1px solid currentColor', borderRadius: 6, padding: '6px 12px'
    };

    function Icon({ size = 18 }) {
      return h('svg', { width: size, height: size, viewBox: '0 0 16 16', 'aria-hidden': true },
        h('path', { fill: 'currentColor', d: 'M6 0h4v4h2v2h4v4h-4v2h-2v4H6v-4H4v-2H0V6h4V4h2Z' }));
    }

    // Five original 16×16 sprites per sample, bundled for an offline first paint.
    const examples = [
      [
        "地牢宝箱",
        "Dungeon chest",
        false,
        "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"
      ],
      [
        "废弃矿洞",
        "Abandoned mine",
        true,
        "iVBORw0KGgoAAAANSUhEUgAAAFAAAAAQCAYAAACBSfjBAAAACXBIWXMAAAPoAAAD6AG1e1JrAAADrElEQVRYha3YW0gUURgA4CWbxgbNkbyvgpdNCXPNLUolWhXR0BZ8aImu5ENuRlIGFYQP7kvZg4RBSWAKFoEUXQwf0uwliIpC6mGDLi+97YM9ROi+/fH/68zsZWbOOWMHfvYyO8y/3/7/OWfH5bIdEqQH71DAPHiHDOYhMpzm7nLJGSqYhdAFF+e/6nE2NERhn4iiQ72LxWBuZVUP7bU9ogEVW/0OK79G4O+XAYo/kTAsP+5kICbn//7zj6RgIW7aIAEGQk3OfjMNG0QJ+va54e3QbmhqbCe04KEzUFzooWD/igqEGsvh9SU/qBu3wIXwM2huPQVlVT6oqmmhR4zwRMQCUYbusq0QudkKpxsKCe1TYBu8ClRwVqAEox0lMN/vgV2+FgLDx5rqJnpk4SHMaKASfk91Quv+IJw7PwruovqkYFSgBKW5KrT5O3Q8sfJXoCFfJcSpD8vg3dsDOdlugTaOA2LlIZ5RbbxtK8GeohyoK8gmvK6uY0L5I46/Ip8Q784sgdfbJt6+WHlaqxpVxzsUwmk/cBGCJ0cS8HiHrONh1bHbNT3/6zfGYXz8PgVCiuSPQIFACC4P34Ox2wvgKy6idua++NO5jzB45RrBZSkqHNmRDy9CtdzVN7eySm2LbYp4WIn8gAbe0tHtUJmdS238sr+eE1GCyM8owWHLYiU+761aQ+S4eoYKDxajMDT8hFoVKxHPL8jk/gElwvNUevWSx3bmR1Sgb3BCx8PX3dUFNB+yEeN4uEggnta2YoiSjqflj4jTJ2rAnbWZq321OU9rVw2RowolGLv1CLy1zSnzRRwRFxasSOvzFbgzG02b83A+PN5QwoEoQyw6bdKyvIjx1dbAM95vL89jIiIWznmpiwQ+P1jt5kGUUhaM5GO+UpWSsK5CheY8rL5kKF5EmaoPV9x0JB7E+NxnlT8LUas+s0UC3+v1xhFtty9G65oft0dUbBYNHkQZlh+22VQYCzER0Dx/O0Q7QO34QGMZbY8sKlFKaF+rIdGcYI6oEKB1hbEQebYqMuzMLaQvMhn0pHyevU1RM1VLRB5AXJGv+hmI9l/ADlFhACbvEfkWFmtEBJw57BPe4rAQ7c5GNA5EvkSsEF1MFJGFxR4RAd8Mrg8RnwtdOaUSOTbW5kngioyI4Z464T/o669EYz4UB0xHdHKD4b8g4vYGwyUMaCBiOK3C5pI8CnFAHBKUq6UUTvLXtjcYDgHjSTjDc60NJ7e3EofT21vaWF/+if+P/wHGW24Od/mcDgAAAABJRU5ErkJggg=="
      ],
      [
        "史莱姆",
        "Slime",
        false,
        "iVBORw0KGgoAAAANSUhEUgAAAFAAAAAQCAYAAACBSfjBAAAACXBIWXMAAAPoAAAD6AG1e1JrAAADN0lEQVRYhc3YQWgTQRQG4NA0YaGXEkLaUKmgpihUjBcpRRQVFWmtsbaFiIrSQw6CBQUV9CIo4qVehN4KIoIoIngQRCgeRCgFIeDBQ44q9az0OvKPecvbl3m7s9ZSB366O51Nt9++2dlNJqO0rkyPoWQ2qeW6CwZJc0w+WzCIb/+GNKBdXZkNsxmIue6CaV2um+aend6IAPp+45pZ3jUUwdL6/0vAIF82cUmDh3/aF5AjIc3hqsWS/T6IuWzRuLLhgEG+bM4vnwyDY698Oh3m7ue6FyKvvjSAHOlC3+ifCzBctdsSVv3b2aJ5s3rT5umXqTAjd/b7IQKrUp/qSNL9MGjj/fi5GMnk61pH4hCBtfZswYYA3w4OWcQ4SBegazsOEEDy/FMhUuV9W3tnw6sQOfDgsBMxUPAetc44ATVEjscBKbcKpUREn2h4qDoNjwBVRMA03k+HeBqgRAzaeBNL47F4pX0Vm933GzYSMQnPBxE4uE24Mv1kzMYFCBCMoamL/eetuQge+gjw+OPJKKKsPBcecmThqKlcPGhDiEEbECD4iYsAKBeeBijxsM/R+D4AXYiER+fvAqTzkYjAANKxZiOsMMLiVUfb+KwQkC8Y9Md78v0ROPRhHKqPAKkSA1aBuDIE5QsIiK+1sUjlxQHe6x+0gHRfdOGt/nrZATg6XzPbr8/YSERgPFw55cRy9UUqUK64wHOtwugnPATV2PWPAAHzYcc2ddry7A16LSDG41g+bQlQTmWcF/oIUCISIMZKOJnbH2eSAWUFUp8GOLE0bk/IB1AuJLy6gIO44FB59HsAUmW67nu8j8A0QJq+uKg4f7lw8AAZ42i8RSRAjuMTvpgE+bK62iatwnK6EpIWuge6KlDD8gXENs0QLXK8Bbz06sS6ANEAMnDurFfk6jtf2uKFSHgSEAsXItHiogH6JAKIJheItHjUANNbPWQjX+F4f0Y0QGCKIq7p+2JgqxOPjgcEVbYPHH+c4VXn86ahjidEGdzrKK7nQN5oKuNEOZTWryEiqErKYrHPIiJ89eUNIPSsR0iufe0xJs27rjqef4UVl7gPD5QvDXy+TKDXtaRox6/nTeRv22+6uYjlnTYAugAAAABJRU5ErkJggg=="
      ],
      [
        "长剑",
        "Longsword",
        false,
        "iVBORw0KGgoAAAANSUhEUgAAAFAAAAAQCAYAAACBSfjBAAAACXBIWXMAAAPoAAAD6AG1e1JrAAAEI0lEQVRYha3YfUjUdxwHcGk15IeFDzW9665VdmVlLqZr3bwrc5tkD9MibUlU1pYh1WRlDYxsVAYR1mCs9U+PR49Wa6d30T8FxeZSejByWbM/yiJ1Glp06Yp3fD7x+/G72/V7vC+8+T1woLz4fL6fL7+o9wcOhTxRupeA4ERuxUTbQVH6zXsDhkCeSP3t6EEWJA91gq6KPyS0s9fa0P68j6MfUcBrQEqkEAmu91UAlc2nFBEJra0rICUSiIRWvusGaM1ddVwZkcDK91zE5n8ecvQjCjh/tRX/dj/jRAJRxKvuuor0C4tVAe8+CeBsXSOH7s0ixg5OYby6FwFsbugEPWsC/P2YF7uamnQiChJgc2s7fiscz/dmEAmspucOvrqyHWPnb9cMWFq6A7/urzONSBVHeGX1HXAW12lr4+zZFQxY0/IHao96cK+7Vxeix9/MgCXLS/HzggxTiHoAaRGWCDhrZil27j5jClE3IC3Ccn25mvEOdFw3hFi114fGW4+QZR3FlWi0nUXAglqfJkA54oKFG7F4RZWpSjQEGA7x9L4jQYjq01pA+ZZjqN79C9anDJNaOxhRfVobAQyHGFqJWie1YcAgxO4/ccL7F7d145N2RhuzLB2VbX6VqhSwfHU1YgcnMmAwooBF+UuxcsUGRUSjgKHt7HZ/Dc/pSxLi49oq/PesQRXRFKAcUQSk57jY0UiwpcIyL11DWwvIKajglibAgqUbMW3kBI4tJonzLkDx7EeAaUt28L08Wv5/AvJdaeEKJEhCpHcV2RmMqAWw/uVL44DywULXnJslONV5XudhW2BEwurr7MbTLT/iRnKq4oGbgM41/Y3P1+5E/jgHGipd+H5qKhyOWXCtP4i0z4p1IdJAoRQ6rOh74NV02CYsyianG0Ujh0uHacOIVHmONakYsS0T80ZbdZ8RbTFJjHc7bTq+iI9RbV3CE6sty25FUvRwvifExIQM3e1Madj7DQMSpBIgIfW3bED/tXXo9+bhQXkm5tisnOKUD421MgFSJsclor44GTk2i45KFDAuPpnhPoqL58k80z5MtQrFq3/ZRAYUn43gEdx0ywec60XjFREJyOOySxUn3vusI6R3mquRgCpbf4Il2ymByRF7Ht9UHSa5zlw+F4pgcsTnh86pViNVoB40+SKkZk9ZUOuGIoaDFHHoOj8hXQLs+jgFPWUzpGg6XIcODBGxqWYTeu+rT+P/D4y3iAHfZW5ppSqkPZf2Xto6jCASzrfuDJxcmx90jCHEwP3DqtOY29mbJ1XcC38W+u/kce5NStNehaGAK3Mykef+FPWeHzRN49AzoLgfFiXYFSvQUjIFk87kIt71iakqlCPRvX9rIVcmRamVaf/r+G4KDxIRkeA0471rmfv0FaXr85fefU9t6fn0FW6/C/fuDTIWDaAUVU4tAAAAAElFTkSuQmCC"
      ]
    ];
    function Panel() {
      const [zh, setZh] = useState(() => (document.documentElement.lang || navigator.language).toLowerCase().startsWith('zh'));
      const home = zh ? 'https://pixelatlas.org/' : 'https://pixelatlas.org/en/';
      const search = zh ? '搜索像素素材' : 'Search pixel art';
      const external = { target: '_blank', rel: 'noopener noreferrer' };
      const destination = (query, kit) => {
        const url = new URL('explore/', home);
        if (query) url.searchParams.set('q', query);
        if (kit) url.searchParams.set('kit', '1');
        url.searchParams.set('utm_source', 'dsh');
        return url.href;
      };
      const muted = { opacity: .72, fontSize: 13 };
      const border = '1px solid color-mix(in srgb, currentColor 18%, transparent)';
      const cards = examples.map(([cn, en, kit, image]) => {
        const label = zh ? cn : en;
        return h('a', { ...external, key: en, href: destination(label, kit),
          style: { color: 'inherit', textDecoration: 'none', border, borderRadius: 14, padding: 9, minWidth: 0 }
        },
          h('div', { style: { background: '#10172b', borderRadius: 8, padding: '24px 12px' } },
            h('img', { alt: '', src: 'data:image/png;base64,' + image,
              style: { display: 'block', imageRendering: 'pixelated', width: '100%', maxWidth: 280, margin: 'auto' } })),
          h('div', { style: { ...row, justifyContent: 'space-between', padding: '12px 5px 4px' } },
            h('strong', null, label), h('span', { style: muted }, kit ? (zh ? '成套搜 ↗' : 'Kit ↗') : '↗')));
      });
      return h('section', { lang: zh ? 'zh-CN' : 'en', style: {
        padding: 'clamp(16px, 4vw, 48px)', overflow: 'auto', height: '100%', boxSizing: 'border-box'
      } }, h('div', { style: { margin: '0 auto', maxWidth: 760 } },
        h('div', { style: { ...row, justifyContent: 'space-between' } },
          h('h2', { style: { margin: 0, fontSize: 25 } }, zh ? '像素星图' : 'Pixel Atlas'),
          h('button', { type: 'button', style: { ...control, border, cursor: 'pointer' }, onClick: () => setZh(!zh) },
            zh ? 'English' : '中文')),
        h('p', { style: muted }, zh ? '1,409,404 张 16×16 像素素材 · 中英文都能搜' : '1,409,404 sprites at 16×16 · Search in English or Chinese'),
        h('form', {
          role: 'search', style: { ...row, marginBlock: '24px 36px' },
          onSubmit(event) {
            event.preventDefault();
            window.open(destination(event.currentTarget.elements.q.value.trim()), '_blank', 'noopener,noreferrer');
          }
        },
          h('input', { type: 'search', name: 'q', 'aria-label': search, maxLength: 180,
            placeholder: zh ? '试试「蓝蘑菇」或 blue mushroom' : 'Try “blue mushroom” or 蓝蘑菇',
            style: { ...control, fontSize: 15, border, borderRadius: 10, padding: '0 14px', height: 44, flex: '1 1 170px', minWidth: 0 } }),
          h('button', { type: 'submit', style: { ...control, border: 0, color: '#161521', background: '#ffcd54',
            height: 44, padding: '0 22px', borderRadius: 10, cursor: 'pointer', fontWeight: 600 } }, zh ? '搜索 ↗' : 'Search ↗')),
        h('h3', null, zh ? '从一组素材开始' : 'Start with a collection'),
        h('div', { style: { display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(260px, 100%), 1fr))', gap: 14 } }, ...cards),
        h('p', { style: { ...muted, lineHeight: 1.7, marginBlock: 22 } },
          zh ? '在新标签页中找相似、换画风或导出 PNG。' : 'Explore similar sprites, change styles or export PNGs in a new tab. ',
          h('a', { ...external, style: { color: 'inherit' }, href: home + '?utm_source=dsh' }, zh ? '打开官网 ↗' : 'Open site ↗'))));
    }

    function apply(ctx) {
      ctx.slots.inject('main', () => ctx.slots.register({ name: 'main', key: id }, Panel));
      ctx.slots.inject('sidebar.panellist', () => ctx.slots.register({
        name: 'sidebar.panellist', id, order: 20, label: () => 'Pixel Atlas · 像素星图'
      }, Icon));
    }

    return { apply, inject: ['slots'] };
  }
});
