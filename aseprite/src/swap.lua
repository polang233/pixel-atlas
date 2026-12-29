-- Run the compact picker inside a modal transaction. Its temporary edits
-- render on the real canvas, but never become steps in the user's history.
local Swap={}

function Swap.target(tr,inspect)
  local doc,layer,cel=app.sprite,app.layer,app.cel
  if not doc or not cel or not layer or not layer.isImage or layer.isBackground or layer.isTilemap or layer.isReference then
    return nil,tr("Select a sprite on a regular image layer.","请选中普通图层上有内容的一帧。")
  end
  local parent=layer
  while parent~=doc do
    if not parent.isVisible or not parent.isEditable then
      return nil,tr("Show and unlock the layer and its groups first.","请先显示并解锁当前图层及其所在组。")
    end
    parent=parent.parent
  end
  for _,other in ipairs(layer.cels) do
    if other~=cel and other.image.id==cel.image.id then
      return nil,tr("Unlink this cel before swapping to protect other frames.","请先取消当前帧的链接，避免影响其他帧。")
    end
  end
  local b=cel.bounds
  local target={sprite=doc,layer=layer,cel=cel,frame=cel.frameNumber,position=cel.position}
  if b.width<=16 and b.height<=16 then
    target.x=b.x-(16-b.width)//2
    target.y=b.y-(16-b.height)//2
    if not inspect then target.original=Image(cel.image) end
  else
    local sel=doc.selection
    local r=sel.bounds
    local help=tr("For a larger layer, select a 16 x 16 square inside the cel.",
                  "较大的图层请在当前帧图像内框选 16 x 16 的正方形。")
    if sel.isEmpty or r.width~=16 or r.height~=16 or r.x<b.x or r.y<b.y or
       r.x+16>b.x+b.width or r.y+16>b.y+b.height then return nil,help end
    for y=r.y,r.y+15 do for x=r.x,r.x+15 do
      if not sel:contains(Point(x,y)) then return nil,help end
    end end
    target.x=r.x;target.y=r.y
    target.patch=Point(r.x-b.x,r.y-b.y)
    if not inspect then target.original=Image(cel.image,Rectangle(target.patch.x,target.patch.y,16,16)) end
  end
  return target
end

local function apply(t,img)
  assert(app.sprite==t.sprite and app.cel==t.cel,"The active layer or frame changed.")
  if t.patch then
    -- SRC copies transparent pixels as well and keeps the rest of a large cel.
    t.cel.image:drawImage(img or t.original,t.patch,255,BlendMode.SRC)
  else
    t.cel.image=img or t.original
    t.cel.position=img and Point(t.x,t.y) or t.position
  end
end

local function metadata(t,it)
  -- Never replace an artist's layer name, annotations or unrelated frame data.
  if t.patch then return end
  local layer=t.layer
  local ok,prev=pcall(json.decode,layer.data)
  if ok and (type(prev)=="userdata" or type(prev)=="table") and prev.source=="Pixel Atlas" and type(prev.datasetIndex)=="number" and #layer.cels==1 then
    if layer.name:match(" #"..tostring(math.tointeger(prev.datasetIndex or -1)).."$") then
      layer.name=it.group.name..(it.id and (" #"..it.id) or "")
    end
    layer.data=it.id and json.encode{source="Pixel Atlas",datasetIndex=it.id,cell=it.cell,
      url="https://pixelatlas.org/en/explore/?cell="..it.cell} or ""
  end
end

function Swap.run(t,choose)
  local rollback={}
  local chosen,item
  local function replace(img)
    apply(t,img)
    app.refresh()
  end
  local ok,err=pcall(app.transaction,"Preview Pixel Atlas sprite",function()
    chosen,item=choose(replace)
    -- Aseprite rolls back on error. Roll back even on Apply so hundreds of
    -- auditions are discarded and undo retains only the final replacement.
    error(rollback,0)
  end)
  app.refresh()
  if ok or err~=rollback then error(err or "Preview did not roll back.") end
  if not chosen then return false end
  app.transaction("Swap Pixel Atlas sprite",function()
    apply(t,chosen)
    metadata(t,item)
  end)
  app.refresh()
  return true
end

function Swap.scene(t)
  local scene=Image(36,36,ColorMode.RGB)
  scene:drawSprite(t.sprite,t.frame,Point(10-t.x,10-t.y))
  return scene
end

-- Keep slot shortcuts stable, even when the middle candidate is removed.
-- Saved scenes contain the real frame composite, including palette and opacity.
Swap.slots=3
function Swap.pin(v,slot)
  local tr=v.tr
  if v.before then return nil,tr("Switch to Preview before pinning.","先切回试换效果，再留作候选。") end
  local free
  for i=1,Swap.slots do
    local pin=v.pins[i]
    if pin and pin.index==v.index then return nil,tr("Already in slot ","已在候选 ")..i end
    if not pin and not free then free=i end
  end
  slot=slot or free
  if not slot or slot<1 or slot>Swap.slots or v.pins[slot] then
    return nil,tr("Full. Right-click a candidate to remove it.","候选已满，右键点候选可移除。")
  end
  v.pins[slot]={index=v.index,scene=v.after}
  return slot,tr("Pinned to slot ","已放入候选 ")..slot
end

-- Prefer an unobstructed side of the window. If the target sits in the
-- middle of a small screen, pan just for the lifetime of the modal picker.
local function placePicker(s,t,b)
  local w,editor=app.window,app.editor
  if not w then return end
  local left,top=math.max(0,w.width-b.width-12),math.max(0,w.height-b.height-12)
  local at=s.swapPosition or {x=left//2,y=top}
  b.x=math.max(0,math.min(at.x,left))
  b.y=math.max(0,math.min(at.y,top))
  if not editor or not editor.mousePos or not editor.spritePos then return end
  local mouse,pixel,z=editor.mousePos,editor.spritePos,editor.zoom
  local x=mouse.x+(t.x+8-pixel.x)*z
  local y=mouse.y+(t.y+8-pixel.y)*z
  local pad=10*z+12
  if x+pad<b.x or x-pad>b.x+b.width or y+pad<b.y or y-pad>b.y+b.height then return end
  if y+pad<top then b.y=top;return end
  if x+pad<left then b.x=left;return end
  if x-pad>b.width+12 then b.x=12;return end
  if y-pad>b.height+12 then b.y=12;return end
  b.y=top
  if top<160 or z<=0 then return end
  local original=editor.scroll
  editor.scroll={x=original.x,y=original.y+(y-(top+90)/2)/z}
  return function()
    if app.editor==editor then editor.scroll=original end
  end
end

-- Modal events are guarded separately from the modeless browser. An exception
-- or the window's close button always cancels, even during a redraw.
function Swap.show(s,t,Panel,Edit)
  local tr=s.tr
  local doc=t.sprite
  local palette=doc.colorMode==ColorMode.INDEXED and Edit.palette(doc) or nil
  local v={index=s.selected,original=Swap.scene(t),tr=tr,items=s.results,db=s.db,pins={}}
  local dlg=Dialog{title="Pixel Atlas  /  Swap"}
  local failed,accepted
  local function protect(fn)
    return function(e)
      local ok,err=pcall(fn,e)
      if not ok then failed=err;dlg:close() end
    end
  end
  local applied=Swap.run(t,function(replace)
    local function selectIndex(i)
      v.index=(i-1)%#v.items+1
      v.item=v.items[v.index]
      v.img=Edit.convert(s.preview(v.item),doc.colorMode,palette,doc.transparentColor)
      v.before=false
      v.notice=nil
      replace(v.img)
      v.after=Swap.scene(t)
      dlg:repaint()
    end
    function v.move(n) selectIndex(v.index+n) end
    function v.compare()
      v.notice=nil
      v.before=not v.before
      if v.before then replace(nil) else replace(v.img) end
      dlg:repaint()
    end
    v.show=selectIndex
    function v.pin(slot)
      local _,hint=Swap.pin(v,slot)
      v.notice=hint
      dlg:repaint()
    end
    function v.unpin(slot)
      v.pins[slot]=nil
      v.notice=tr("Removed candidate ","已移除候选 ")..slot
      dlg:repaint()
    end
    -- Confirm what is visible: finishing on the original keeps the original.
    function v.finish(yes)
      accepted=yes and not v.before
      local b=dlg.bounds
      s.swapPosition={x=b.x,y=b.y}
      dlg:close()
    end
    function v.key(e)
      local row=Panel.swapColumns
      local jump={ArrowLeft=-1,ArrowRight=1,ArrowUp=-row,ArrowDown=row,PageUp=-row,PageDown=row}
      local slot=tonumber(e.code:match("^Digit([123])$") or e.code:match("^Numpad([123])$"))
      if jump[e.code] then v.move(jump[e.code])
      elseif slot then
        if v.pins[slot] then v.show(v.pins[slot].index)
        else v.notice=tr("Empty slot. Use F to pin.","空位，按 F 留下候选。");dlg:repaint() end
      elseif e.code=="KeyF" then v.pin()
      elseif e.code=="Space" then v.compare()
      elseif e.code=="Escape" then v.finish(false)
      elseif e.code=="Enter" or e.code=="NumpadEnter" then v.finish(true)
      else return end
      e.stopPropagation()
    end
    dlg:canvas{id="chooser",width=Panel.swapWidth,height=Panel.swapHeight,focus=true,
      onpaint=protect(function(e) Panel.drawSwap(v,e.context) end),
      onmousedown=protect(function(e)
        local b=Panel.hit(v,e.x,e.y)
        if b and (e.button==MouseButton.LEFT or (b.right and e.button==MouseButton.RIGHT)) then b.run(e) end
      end),
      onmousemove=protect(function(e)
        local b=Panel.hit(v,e.x,e.y)
        local k=b and b.k
        if k~=v.hover then v.hover=k;v.notice=nil;dlg:repaint() end
      end),
      onwheel=protect(function(e) if e.deltaY~=0 then v.move(e.deltaY>0 and 1 or -1) end end),
      onkeydown=protect(v.key)}
    selectIndex(v.index)
    local b=dlg.bounds
    s.trial=v
    -- Measuring bounds can allocate the canvas before the modal is visible.
    local firstPaint
    firstPaint=Timer{interval=0.04,ontick=function() firstPaint:stop();dlg:repaint() end}
    local restore=placePicker(s,t,b)
    firstPaint:start()
    local ok,err=pcall(function() dlg:show{wait=true,bounds=b,autoscrollbars=true} end)
    firstPaint:stop()
    s.trial=nil
    if restore then restore() end
    if not ok then error(err) end
    if failed then error(failed) end
    if accepted then return v.img,v.item end
  end)
  if applied then s.selected=v.index end
  return applied
end
return Swap
