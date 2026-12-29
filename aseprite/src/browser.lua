local Atlas=require("atlas")
local Edit=require("edit")
local Panel=require("panel")
local Swap=require("swap")
local current
local zhStyles={"地牢","田园","赛博朋克","恐怖","中世纪","太空","蒸汽朋克","海洋","日式","武侠","废墟","糖果","克苏鲁","仙侠","西部","僵尸","沙盒"}

local function guarded(fn)
  return function(...)
    local ok,err=pcall(fn,...)
    if not ok then app.alert{title="Pixel Atlas",text=tostring(err)} end
  end
end

local function open(plugin)
  if current then current:close(); return end
  local prefs=plugin.preferences
  local zh=prefs.lang=="zh" or (not prefs.lang and (app.preferences.general.language or ""):sub(1,2)=="zh")
  local db,degraded=Atlas.installed(plugin.path)
  local s={db=db,zoom=({[1]=1,[2]=2,[3]=3})[prefs.zoom] or 2,query="",mode="browse",style=0,background=prefs.background or 1,
           selected=1,saved={},stars={},history={}}
  local dlg,updating,changing,debounce,siteListener
  local function tr(en,cn) if zh then return cn else return en end end
  s.tr=tr
  local savedKeys,seen={},{}
  for key in tostring(prefs.saved or ""):gmatch("%d+") do
    local id=tonumber(key)
    if id>=1 and id<=1409404 and not seen[id] and #savedKeys<256 then
      seen[id]=true
      savedKeys[#savedKeys+1]=id
      local idx=db:resolve(id)
      if idx then s.saved[#s.saved+1]=idx;s.stars[idx]=true end
    end
  end
  if degraded then
    s.notice=tr("Full library unavailable. Using starter.","完整图库无法读取，已使用精选库。")
  end
  local function repaint() if dlg then dlg:repaint() end end
  -- Keep a rendered image, never a cel handle, across document edits. A
  -- deferred refresh runs after Aseprite has finished updating the new site.
  local observed,changeListener,commandListener,sceneTimer
  local function detach()
    if changeListener then
      for _,doc in ipairs(app.sprites) do
        if doc.id==observed then doc.events:off(changeListener);break end
      end
    end
    observed=nil;changeListener=nil
  end
  local function queueScene()
    if not changing and dlg and not sceneTimer.isRunning then sceneTimer:start() end
  end
  local function refreshScene()
    sceneTimer:stop()
    if changing or not dlg then return end
    local doc=app.sprite
    local id=doc and doc.id
    if observed~=id then
      detach()
      observed=id
      if doc then changeListener=doc.events:on("change",queueScene) end
    end
    local old=s.scene
    local title,frame=s.sceneLayer,s.sceneFrame
    local x,y,reason=s.sceneX,s.sceneY,s.sceneReason
    local t,why=Swap.target(tr,true)
    s.scene=t and Swap.scene(t)
    s.sceneLayer=t and t.layer.name
    s.sceneFrame=t and t.frame
    s.sceneX=t and t.x;s.sceneY=t and t.y
    s.sceneReason=why
    if title~=s.sceneLayer or frame~=s.sceneFrame or x~=s.sceneX or y~=s.sceneY or reason~=why
       or (old and s.scene and not old:isEqual(s.scene)) then repaint() end
  end
  sceneTimer=Timer{interval=0.06,ontick=guarded(refreshScene)}
  local function apply(items,mode,approx,selection)
    s.results=items
    s.mode=mode
    s.missing=db.keys and #items==0 and ((mode=="browse" and (s.query:match("^#%d") or s.query:find("cell=%d+"))) or (mode=="saved" and #savedKeys>0))
    s.approx=approx
    s.selected=math.max(1,math.min(selection or 1,#items))
    s.notice=nil
    s.hover=nil
    repaint()
  end
  local styles,styleMap
  local function stop()
    if debounce then debounce:stop() end
  end
  local function sync()
    stop()
    updating=true
    dlg:modify{id="query",text=s.query}
    dlg:modify{id="style",option=styles[s.style+1]}
    updating=false
  end
  local function search()
    stop()
    s.query=dlg.data.query:match("^%s*(.-)%s*$")
    s.style=styleMap[dlg.data.style] or 0
    local results,approx,reference=s.db:search(s.query,s.style,s.target)
    if reference then
      s.target=nil;s.style=0
      if results[1] then s.query="#"..results[1].id end
      sync()
    end
    s.history={}
    apply(results,"browse",approx)
  end
  debounce=Timer{interval=0.18,ontick=guarded(search)}
  local function queue()
    if updating then return end
    stop()
    debounce:start()
  end
  function s.kit(q)
    s.target=nil;s.query=q;s.style=0
    sync();search()
  end
  function s.setZoom(zoom)
    if zoom<1 or zoom>3 then return end
    prefs.zoom=zoom;s.zoom=zoom
    s.hover=nil;s.notice=nil
    repaint()
  end
  function s.page(n)
    if #s.results==0 then return end
    local _,size=Panel.grid(s.zoom)
    local pages=math.ceil(#s.results/size)
    s.selected=((s.selected-1)//size+n)%pages*size+1
    s.notice=nil
    repaint()
  end
  function s.cycle()
    s.background=s.background%3+1
    prefs.background=s.background
    repaint()
  end
  function s.pickColor(c)
    app.fgColor=c
    s.notice=tr("Foreground color updated","已设为前景色")
    repaint()
  end
  local function savedItems()
    local items={}
    for i,idx in ipairs(s.saved) do items[i]=s.db:item(idx) end
    return items
  end
  -- Keep only the last few detours. Typed searches always start a fresh trail.
  local function remember()
    local item=s.results[s.selected]
    s.history[#s.history+1]={
      mode=s.mode,query=s.query,style=s.style,target=s.target,approx=s.approx,
      selected=s.selected,idx=item and item.idx,results=s.results
    }
    if #s.history>8 then table.remove(s.history,1) end
  end
  function s.back()
    stop()
    local prev=table.remove(s.history)
    if not prev then return end
    s.query=prev.query;s.style=prev.style;s.target=prev.target
    sync()
    if prev.mode=="saved" then
      prev.results=savedItems()
      for i,it in ipairs(prev.results) do
        if it.idx==prev.idx then prev.selected=i;break end
      end
    end
    apply(prev.results,prev.mode,prev.approx,prev.selected)
  end
  function s.savedView()
    if s.mode=="saved" then return s.back() end
    stop()
    remember()
    s.query="";s.style=0;s.target=nil
    sync()
    apply(savedItems(),"saved")
  end
  function s.save()
    local it=s.results[s.selected]
    if not it or not it.idx then return end
    local idx=it.idx
    if s.stars[idx] then
      s.stars[idx]=nil
      for i,key in ipairs(savedKeys) do if key==db:key(idx) then table.remove(savedKeys,i);break end end
      for i,key in ipairs(s.saved) do if key==idx then table.remove(s.saved,i);break end end
    else
      if #savedKeys>=256 then return app.alert(tr("Saved limit: 256 sprites.","最多收藏 256 张素材。")) end
      s.stars[idx]=true
      table.insert(s.saved,idx)
      table.insert(savedKeys,db:key(idx))
    end
    prefs.saved=table.concat(savedKeys,",")
    if s.mode=="saved" then
      return apply(savedItems(),"saved",false,s.selected)
    end
    repaint()
  end
  function s.select(idx,e)
    s.selected=idx;s.notice=nil
    if e and e.button==MouseButton.RIGHT then s.save() else repaint() end
  end
  function s.similar()
    stop()
    local it=s.results[s.selected]
    if it and it.idx then
      remember()
      s.style=0;s.query=it.group.name;s.target=nil
      sync()
      apply(s.db:search("",0,nil,it),"similar")
    end
  end
  local function launch(url)
    app.command.Launch{path=url}
  end
  local function site()
    return "https://pixelatlas.org/"..tr("en/","")
  end
  function s.home() launch(site().."?utm_source=aseprite") end
  function s.guide() launch(site().."?utm_source=aseprite#aseprite") end
  function s.github() launch("https://github.com/polang233/pixel-atlas") end
  function s.hf() launch("https://huggingface.co/collections/polang233/pixel-atlas") end
  function s.updates() launch("https://github.com/polang233/pixel-atlas/releases") end
  function s.web()
    local it=s.results[s.selected]
    local base=site().."explore/?utm_source=aseprite"
    if it and it.cell then base=base.."&cell="..it.cell end
    launch(base)
  end
  function s.preview(item)
    local img=s.db:image(item)
    if not s.palette then return img end
    if s.sourceImage~=img then
      s.sourceImage=img
      s.recolored=Edit.convert(img,ColorMode.RGB,s.palette)
    end
    return s.recolored
  end
  local function checkPalette()
    if not s.palette then return end
    if app.sprite and s.paletteDoc==app.sprite.id and app.frame and s.paletteFrame==app.frame.frameNumber then return end
    s.palette=nil
    s.sourceImage=nil
    s.notice=tr("Canvas changed. Original colors restored.","画布已切换，恢复原色。")
    repaint()
  end
  function s.togglePalette()
    if s.palette then s.palette=nil
    elseif not app.sprite then return app.alert(tr("Open a sprite with a palette first.","请先打开带调色板的画布。"))
    else
      s.palette=Edit.palette(app.sprite)
      s.paletteDoc=app.sprite.id
      s.paletteFrame=app.frame.frameNumber
    end
    s.notice=nil
    s.sourceImage=nil
    repaint()
  end
  function s.matchColor()
    if s.mode~="browse" then return end
    local c=app.fgColor
    if s.target then s.target=nil else s.target={c.red,c.green,c.blue} end
    search()
  end
  function s.insert()
    checkPalette()
    local it=s.results[s.selected]
    if it then
      Edit.insert(s.db,it,s.preview(it))
      refreshScene()
      s.notice=tr("Inserted in a new layer","已插入新图层")
      s.hover=nil
      repaint()
    end
  end
  function s.makeSheet()
    checkPalette()
    local items={layout=s.results.layout}
    local grid,per=Panel.grid(s.zoom)
    local first=(s.selected-1)//per*per+1
    local all=s.mode=="saved" or s.mode=="local"
    for i=all and 1 or first,all and #s.results or math.min(first+per-1,#s.results) do
      items[#items+1]=s.results[i]
    end
    if #items==0 then return end
    local sheet=Edit.sheet(s.db,items,all and (#items<=24 and 6 or 12) or grid.columns,s.palette)
    s.notice=tr("Created sheet with ","新建精灵表，图层数 ")..#sheet.layers
    repaint()
  end
  function s.openSheet(path)
    stop()
    local items=Edit.loadSheet(path)
    remember()
    s.target=nil;s.style=0;s.query=""
    sync()
    apply(items,"local")
  end
  function s.import()
    local picker=Dialog{title=tr("Open a 16 x 16 sprite sheet","打开 16 x 16 精灵表")}
    picker:file{id="path",open=true,filetypes={"png"},title=tr("Choose a PNG","选择 PNG")}
    picker:button{id="ok",text=tr("Open","打开")}:button{text=tr("Cancel","取消")}
    picker:show()
    local data=picker.data
    if data.ok and data.path and #data.path>0 then
      s.openSheet(data.path)
    end
  end
  function s.handleKey(e)
    local cols=Panel.grid(s.zoom).columns
    local keys={ArrowRight=1,ArrowLeft=-1,ArrowUp=-cols,ArrowDown=cols}
    if keys[e.code] then
      s.select(math.max(1,math.min(#s.results,s.selected+keys[e.code])))
    elseif e.code=="Enter" or e.code=="NumpadEnter" then s.insert()
    elseif e.code=="Space" then s.save()
    elseif e.code=="KeyR" then s.swap()
    elseif e.code=="Digit1" then s.setZoom(1)
    elseif e.code=="Digit2" then s.setZoom(2)
    elseif e.code=="Digit3" then s.setZoom(3)
    elseif e.code=="Backspace" and #s.history>0 then s.back()
    elseif e.code=="PageDown" then s.page(1)
    elseif e.code=="PageUp" then s.page(-1)
    else return end
    e.stopPropagation()
  end
  local show
  function s.swap()
    if not s.results[s.selected] then return end
    checkPalette()
    local t,reason=Swap.target(tr)
    if not t then refreshScene();s.notice=reason;s.hover=nil;repaint();return end
    stop()
    local bounds=dlg.bounds
    sceneTimer:stop()
    changing=true
    dlg:close()
    local ok,applied=pcall(Swap.show,s,t,Panel,Edit)
    s.trial=nil;s.hover=nil
    changing=false
    s.notice=ok and (applied and tr("Replaced. Undo once to restore.","已替换，可以一次撤销。") or tr("Original restored","已保留原图")) or nil
    show(bounds)
    if not ok then error(applied) end
  end
  function s.about()
    local page={tr=tr,version=tostring(plugin.version),lite=s.db.keys,
      github=s.github,hf=s.hf,updates=s.updates,guide=s.guide,home=s.home}
    local about=Dialog{title="Pixel Atlas  /  "..tostring(plugin.version)}
    about:canvas{id="about",width=Panel.aboutWidth,height=Panel.aboutHeight,
      onpaint=function(e) Panel.drawAbout(page,e.context) end,
      onmousemove=function(e)
        local hit=Panel.hit(page,e.x,e.y)
        local k=hit and hit.k
        if k~=page.hover then page.hover=k;about:repaint() end
      end,
      onmousedown=guarded(function(e)
        local hit=Panel.hit(page,e.x,e.y)
        if hit and e.button==MouseButton.LEFT then hit.run() end
      end)}
    about:newrow():button{text=tr("Close","关闭")}
    s.aboutPage=page
    page.dialog=about
    about:show{autoscrollbars=true}
    s.aboutPage=nil
  end
  function s.language()
    stop()
    changing=true
    dlg:close()
    zh=not zh
    prefs.lang=zh and "zh" or "en"
    changing=false
    show()
  end
  show=function(bounds)
    styles={tr("All styles","全部")}
    styleMap={}
    for i,style in ipairs(s.db.meta.styles) do
      local title=tr(style:sub(1,1):upper()..style:sub(2),zhStyles[i])
      styles[i+1]=title;styleMap[title]=i
    end
    dlg=Dialog{title="Pixel Atlas  /  Sprite browser",onclose=function()
      stop()
      sceneTimer:stop()
      if not changing then
        detach()
        if commandListener then app.events:off(commandListener);commandListener=nil end
        current=nil
        if siteListener then app.events:off(siteListener);siteListener=nil end
        s.db:close()
        dlg=nil
      end
    end}
    dlg:entry{id="query",text=s.query,focus=true,placeholder="Slime / #28760 / URL",onchange=queue}
      :samerow():button{text=tr("Search","搜索"),hexpand=false,onclick=guarded(search)}
      :samerow():combobox{id="style",options=styles,option=styles[s.style+1],hexpand=true,onchange=queue}
      :samerow():button{text=tr("中文","EN"),hexpand=false,onclick=guarded(s.language)}
    dlg:newrow():canvas{
      id="tray",width=Panel.width,height=Panel.height,hexpand=true,vexpand=true,
      onpaint=function(e) Panel.draw(s,e.context) end,
      onmousemove=function(e)
        local hit=Panel.hit(s,e.x,e.y)
        local k=hit and hit.k
        if k~=s.hover then
          s.hover=k
          if k=="scene" or k=="swap" then queueScene() end
          repaint()
        end
      end,
      onmousedown=guarded(function(e)
        local hit=Panel.hit(s,e.x,e.y)
        if hit and (e.button==MouseButton.LEFT or hit.k:match("^tile")) then hit.run(e) end
      end),
      ondblclick=guarded(function(e)
        local hit=Panel.hit(s,e.x,e.y)
        if hit and hit.k:match("^tile") and e.button==MouseButton.LEFT then s.insert() end
      end),
      onwheel=function(e) if e.deltaY~=0 then s.page(e.deltaY>0 and 1 or -1) end end,
      onkeydown=guarded(s.handleKey)
    }
    current=dlg
    s.dialog=dlg
    refreshScene()
    dlg:show{wait=false,bounds=bounds,autoscrollbars=true}
    repaint()
  end
  s.results=s.db:search("",0)
  show()
  siteListener=app.events:on("sitechange",function()
    if changing then return end
    checkPalette()
    queueScene()
  end)
  -- Some selections and layer toggles do not create an undo state.
  commandListener=app.events:on("aftercommand",queueScene)
  return s
end

local function close()
  if current then current:close() end
end

return {open=open,close=close}
