-- Draw the contact sheet with integer zoom and hit-test the same rectangles.
local glyphs=require("glyphs")
local marks=require("brand")
local Swap=require("swap")
local Panel={width=410,height=300,swapWidth=410,swapHeight=186,swapColumns=10,aboutWidth=312,aboutHeight=216}
local grids={
  {columns=12,rows=8,pitch=20,size=18},
  {columns=6,rows=4,pitch=41,size=38},
  {columns=4,rows=3,pitch=54,size=52}
}
function Panel.grid(zoom)
  local spec=grids[zoom] or grids[2]
  return spec,spec.columns*spec.rows
end
local ink,well,tile,edge,dim,text,mint,gold,lavender=
  0x131629,0x1b2038,0x272e4d,0x394362,0xa8b4d5,0xf6f4ef,0x68f2cc,0xffd376,0xc3acf9
local colors=setmetatable({},{__mode="v"})
local function color(rgb)
  if not colors[rgb] then colors[rgb]=Color{r=rgb>>16,g=(rgb>>8)&255,b=rgb&255} end
  return colors[rgb]
end

local function swatches(image)
  local hits,keys={},{}
  local pc=app.pixelColor
  for px in image:pixels() do
    local value=px()
    if pc.rgbaA(value)>=128 then
      local rgb=pc.rgbaR(value)*65536+pc.rgbaG(value)*256+pc.rgbaB(value)
      if not hits[rgb] then keys[#keys+1]=rgb end
      hits[rgb]=(hits[rgb] or 0)+1
    end
  end
  table.sort(keys,function(a,b) return hits[a]>hits[b] or (hits[a]==hits[b] and a<b) end)
  for i=#keys,9,-1 do keys[i]=nil end
  local function lum(a) return (a>>16)*3+((a>>8)&255)*5+(a&255) end
  table.sort(keys,function(a,b) return lum(a)<lum(b) end)
  return keys
end

local function inside(b,x,y)
  return x>=b.x and x<b.x+b.w and y>=b.y and y<b.y+b.h
end
function Panel.hit(s,x,y)
  for _,b in ipairs(s.targets or {}) do
    if inside(b,x,y) then return b end
  end
end

local function painter(s,g,width,height)
  local w,h=g.width,g.height
  local x0=math.max(0,(w-width)//2)
  local y0=math.max(0,(h-height)//2)
  s.targets={}
  local function box(x,y,ww,hh,c)
    g.color=color(c)
    g:fillRect(x+x0,y+y0,ww,hh)
  end
  local function label(str,x,y,c,align,limit)
    local parts={}
    local width=0
    local function push(ch)
      local bitmap=glyphs[ch]
      local size=not bitmap and g:measureText(ch)
      local advance=bitmap and 12 or size.width
      parts[#parts+1]={ch=ch,bits=bitmap,w=advance,h=bitmap and 12 or size.height}
      width=width+advance
    end
    for _,cp in utf8.codes(str) do push(utf8.char(cp)) end
    if limit and width>limit then
      while #parts>0 and width>limit-9 do width=width-table.remove(parts).w end
      push("...")
    end
    if align=="center" then x=x-width//2 elseif align=="right" then x=x-width end
    g.color=color(c)
    for _,part in ipairs(parts) do
      if part.bits then
        for row=0,11 do
          local bits=tonumber(part.bits:sub(row*3+1,row*3+3),16)
          for col=0,11 do
            if bits & (1<<col) ~=0 then g:fillRect(x+x0+col,y+y0+row-5,1,1) end
          end
        end
      else
        g:fillText(part.ch,x+x0,y+y0-part.h//2)
      end
      x=x+part.w
    end
  end
  local function target(k,x,y,ww,hh,info,action,right)
    local b={k=k,x=x+x0,y=y+y0,w=ww,h=hh,info=info,run=action,right=right}
    table.insert(s.targets,b)
    return s.hover==k
  end
  local function button(k,str,x,y,ww,hh,active,info,action)
    local hot=target(k,x,y,ww,hh,info,action)
    local disabled=active=="disabled"
    local fill=disabled and tile or (active and mint or (hot and 0x444e71 or 0x303956))
    if active and hot and not disabled then fill=0xa0ffdf end
    box(x+1,y,ww-2,hh,fill)
    box(x,y+1,ww,hh-2,fill)
    label(str,x+ww//2,y+hh//2,disabled and dim or (active and ink or text),"center",ww-4)
  end
  local function image(img,x,y,zoom,size)
    size=size or 16
    local margin=(img.width-size)//2
    g:drawImage(img,margin,margin,size,size,x+x0,y+y0,size*zoom,size*zoom)
  end
  local function checker(x,y,n,step,colors)
    for row=0,n-1 do for col=0,n-1 do
      box(x+col*step,y+row*step,step,step,colors[1+(row+col)%2])
    end end
  end
  box(-x0,-y0,w,h,ink)
  local function mark(key,x,y,scale)
    for _,run in ipairs(marks[key]) do
      box(x+run[1]*scale,y+run[2]*scale,run[3]*scale,scale,run[4])
    end
  end
  return box,label,target,button,image,mark,checker
end

function Panel.draw(s,g)
  local tr=s.tr
  local box,label,target,button,image,mark,checker=painter(s,g,Panel.width,Panel.height)
  local grid,per=Panel.grid(s.zoom)
  box(0,0,Panel.width,30,well)
  local back=#s.history>0
  local hot=target("home",1,0,back and 33 or 104,30,tr("Open pixelatlas.org","打开像素星图主页"),s.home)
  if hot then box(1,1,back and 33 or 104,28,0x39405f) end
  mark("atlas",3,-1,1)
  if back then
    button("back",tr("< Back","< 返回"),34,5,66,21,false,
      tr("Backspace restores the previous view","退格键返回原来的位置"),s.back)
  else
    label("PIXEL ATLAS",39,15,hot and gold or text)
  end
  -- One segmented control for the three starter kits. Each hit area
  -- includes its padding, even when the active query is a free search.
  local isKit=s.mode=="browse" and s.style==0 and not s.target
  local function kit(i,key,query,title,info)
    local x=106+(i-1)*47
    local selected=isKit and s.query==query
    local over=target(key,x,5,47,21,info,function() s.kit(query) end)
    if selected or over then box(x,5,47,21,selected and 0x21434c or 0x39405f) end
    if selected then box(x+1,24,45,2,mint) end
    label(title,x+24,15,selected and mint or text,"center",45)
  end
  box(106,5,141,21,tile)
  kit(1,"adventure","",tr("Adventure","冒险"),tr("Weapons, treasure and magic","武器、宝藏与魔法"))
  kit(2,"mine","mine",tr("Mine","矿洞"),tr("Pickaxes, ore and lanterns","镐、矿石和提灯"))
  kit(3,"farm","farm",tr("Farm","农场"),tr("Crops, fruit and food","蔬果和食物"))
  box(153,9,1,13,edge)
  box(200,9,1,13,edge)
  button("saved",tr("Saved ","收藏 ")..#s.saved,255,5,57,21,s.mode=="saved",tr("Browse your saved sprites","查看收藏夹"),s.savedView)
  button("web",tr("Web >","官网 >"),316,5,44,21,false,tr("Open this sprite at pixelatlas.org","在像素星图打开此素材"),s.web)
  button("about",tr("About","关于"),364,5,39,21,false,tr("Version, links and updates","版本、链接和更新"),s.about)
  local item=s.results[s.selected]
  local pages=math.max(1,math.ceil(#s.results/per))
  local page=(s.selected-1)//per+1
  local first=(page-1)*per
  local caption=s.mode=="similar" and tr("Similar","相似")
    or s.mode=="saved" and tr("Saved","收藏")
    or s.mode=="local" and tr("PNG","本地")
    or s.approx and tr("Related","相关")
    or s.target and tr("Color","颜色")
    or tr("Found","素材")
  label(caption.." "..#s.results,9,43,dim,nil,72)
  for i=1,3 do
    local n=select(2,Panel.grid(i))
    button("zoom"..i,i.."x",80+(i-1)*24,35,22,16,i==s.zoom,
      tr("Thumbnail size  ","缩略图比例  ")..i.."x   /   "..tr(n.." per page","每页 "..n.." 张"),function() s.setZoom(i) end)
  end
  button("prev","<",156,35,17,16,false,tr("Previous page","上一页"),function()s.page(-1)end)
  label(page.."/"..pages,204,43,text,"center",60)
  button("next",">",235,35,17,16,false,tr("Next page","下一页"),function()s.page(1)end)
  local size,step,cols=grid.size,grid.pitch,grid.columns
  local pad=(size-s.zoom*16)//2
  local left=130-(cols*step-step+size)//2
  local top=138-(grid.rows*step-step+size)//2
  for k=1,per do
    local idx=first+k
    local entry=s.results[idx]
    local x,y=left+((k-1)%cols)*step,top+((k-1)//cols)*step
    local hover=entry and target("tile"..k,x,y,size,size,
      tr("Double-click to insert. Right-click to save.","双击插入，右键收藏。"),
      function(e)s.select(idx,e)end)
    local picked=idx==s.selected and entry
    box(x,y,size,size,picked and mint or (hover and lavender or (entry and tile or well)))
    if entry then
      box(x+1,y+1,size-2,size-2,picked and 0x264b56 or (hover and 0x39405f or tile))
      image(s.db:image(entry),x+pad,y+pad,s.zoom)
      if s.stars[entry.idx] then
        local r=s.zoom==1 and 3 or 5
        box(x+size-1-r,y+1,r,r,gold)
        if r==5 then box(x+size-r,y+5,3,2,gold) end
      end
    end
  end
  box(261,34,1,186,edge)
  if item then
    local img=s.preview(item)
    local title=tr(item.group.name,item.group.zh)
    label(title,337,43,text,"center",134)
    local backgrounds={{0x343d5a,0x2b3350},{0xe7edf7,0xcfd7eb},{0x111321,0x111321}}
    local bg=backgrounds[s.background]
    local hot=target("zoom",281,55,112,112,tr("Change preview background","切换预览背景"),s.cycle)
    box(280,54,114,114,hot and mint or edge)
    checker(281,55,14,8,bg)
    image(img,281,55,7)
    if s.lastImage~=img then s.swatches=swatches(img);s.lastImage=img end
    local n=#s.swatches
    for i,v in ipairs(s.swatches) do
      local x=337-(n*14)//2+14*(i-1)
      local preview=target("swatch"..i,x,172,13,10,
        string.format("#%06X",v)..tr("  Set foreground","  设为前景色"),function()s.pickColor(color(v))end)
      box(x,172,13,10,preview and text or edge)
      box(x+1,173,11,8,v)
    end
    if item.idx then
      button("similar",tr("Similar","相似图"),271,188,64,17,s.mode=="similar",tr("Same subject, similar shape and color","寻找同主题、形状和颜色相近的素材"),s.similar)
      button("save",s.stars[item.idx] and tr("Unsave","取消收藏") or tr("Save","收藏"),339,188,63,17,false,
        tr("Toggle saved sprite","切换收藏"),s.save)
    else
      label("16 x 16",337,197,dim,"center")
    end
    if item.id then label("#"..item.id,337,216,dim,"center") end
  else
    box(9,112,243,45,well)
    if s.missing then
      label(tr("Not in the starter set","精选库未收录此图"),130,126,text,"center")
      label(tr("Get the full library or import a PNG.","可加装完整图库或导入官网 PNG。"),130,144,dim,"center")
      button("full",tr("Full library >","完整图库 >"),273,126,125,20,true,"",s.guide)
    else
      label(s.mode=="saved" and tr("No saved sprites yet","还没有收藏") or tr("No matches","没有匹配的素材"),130,126,text,"center")
      label(s.mode=="saved" and tr("Right-click a sprite to save it.","右键点选素材即可收藏。") or tr("Try another subject or clear the style.","请尝试其他关键词或清除画风。"),130,144,dim,"center")
      button("reset",tr("Show starter kit","回到冒险套装"),273,126,125,20,true,"",function()s.kit("")end)
    end
  end
  -- Keep the preview at 7x. The lower strip shows the actual Aseprite
  -- composite, not a blend of the selected thumbnail with a background.
  box(0,234,410,66,well)
  box(0,234,410,1,edge)
  local all=s.mode=="saved" or s.mode=="local"
  button("match",s.target and tr("Clear FG","清除") or tr("Match FG","前景色"),8,243,69,22,
    s.mode~="browse" and "disabled" or s.target~=nil,tr("Sort by foreground color","按前景色排列"),s.matchColor)
  button("palette",s.palette and tr("Original","原色") or tr("Use palette","套色板"),81,243,71,22,s.palette~=nil,
    tr("Try the active palette","试用当前画布的调色板"),s.togglePalette)
  button("import",tr("Open PNG","导入 PNG"),8,270,69,22,false,tr("Open a grid of 16 x 16 tiles","打开 16 x 16 网格图"),s.import)
  button("sheet",all and tr("All to sheet","转分层图") or tr("Page to sheet","分层图"),81,270,71,22,
    not item and "disabled" or false,tr("Make an editable layered sheet","生成可编辑的分层精灵表"),s.makeSheet)
  box(160,242,1,51,edge)
  local x,y=169,239
  local ready=item and s.scene
  local help=s.sceneReason or tr("Swap inside the gold corners","试换金色角标内的素材")
  local over=target("scene",x,y,57,57,help,s.swap)
  box(x,y,58,58,over and mint or edge)
  if s.scene then
    checker(x+1,y+1,7,8,{0x343d5a,0x2b3350})
    image(s.scene,x+1,y+1,2,28)
    -- A 16x16 target is centered within the 28x28 crop at 2x.
    for _,dx in ipairs({-1,1}) do for _,dy in ipairs({-1,1}) do
      local ax=x+(dx==-1 and 11 or 46)
      local ay=y+(dy==-1 and 11 or 46)
      box(dx==-1 and ax or ax-7,ay,8,2,gold)
      box(ax,dy==-1 and ay or ay-7,2,8,gold)
    end end
    label(tr("Canvas","画布").."  /  "..tr("F","帧 ")..s.sceneFrame,235,246,mint,nil,166)
    label(s.sceneLayer,235,263,text,nil,166)
  else
    box(x+1,y+1,56,56,tile)
    for i=0,1 do
      box(x+13+7*i,y+20-7*i,25,25,dim)
      box(x+15+7*i,y+22-7*i,21,21,well)
    end
    label(tr("Canvas","画布局部"),235,246,dim)
    label(app.sprite and tr("Select an editable tile","选中可编辑的素材") or tr("Add a layer to start","插入图层后即可试换"),235,263,text,nil,166)
  end
  button("insert",tr("+ Layer","+ 图层"),235,273,67,20,not item and "disabled" or not ready,
    tr("Insert as a new layer","在选区或画布中央插入新图层"),s.insert)
  button("swap",tr("Swap   R","原位试换  R"),306,273,96,20,ready and true or "disabled",help,s.swap)
  local hint=s.notice
  for _,b in ipairs(s.targets) do if b.k==s.hover then hint=b.info end end
  local library=s.db.keys and tr("Starter","精选库") or tr("Full library","完整图库")
  label(hint or library.."   /   "..tr(per.." per page","每页 "..per.." 张"),10,226,dim,nil,395)
end

function Panel.drawSwap(v,g)
  local tr=v.tr
  local box,label,target,button,image,_,checker=painter(v,g,Panel.swapWidth,Panel.swapHeight)
  local function card(k,col,title,img,active,help,click,right)
    local x=7+col*80
    local hot=target(k,x,3,76,92,help,click,right)
    local accent=col>=2 and gold or mint
    label(title,x+38,10,active and accent or (hot and text or dim),"center",76)
    box(x,20,76,76,active and accent or (hot and lavender or edge))
    if img then
      checker(x+2,22,9,8,{0x343d5a,0x2b3350})
      image(img,x+2,22,2,36)
    else
      box(x+1,21,74,74,hot and 0x363f5a or well)
      box(x+32,48,13,1,dim);box(x+38,42,1,13,dim)
      label(tr("Pin here","放入候选"),x+38,69,dim,"center")
    end
  end
  card("before",0,tr("Original","原图"),v.original,v.before,tr("Show the original on the canvas","画布显示原图"),
       function() if not v.before then v.compare() end end)
  card("after",1,tr("Preview","试换效果"),v.after,not v.before,tr("Preview the current choice","画布显示当前试换效果"),
       function() if v.before then v.compare() end end)
  for i=1,Swap.slots do
    local pin=v.pins[i]
    card("pin"..i,i+1,tr("Pick ","候选 ")..i,pin and pin.scene,pin and not v.before and pin.index==v.index,
      pin and tr("Click to try, right-click to remove","单击试换，右键移除候选") or tr("Keep this preview here","把试换效果留在这里"),
      function(e)
        if not pin then v.pin(i)
        elseif e.button==MouseButton.RIGHT then v.unpin(i)
        else v.show(pin.index) end
      end,pin~=nil)
  end
  local item=v.item
  label(tr(item.group.name,item.group.zh)..(item.id and "  #"..item.id or ""),8,106,text,nil,143)
  label(v.index.." / "..#v.items,402,106,dim,"right",77)
  local n=Panel.swapColumns
  local first=(v.index-1)//n*n
  for i=1,n do
    local at=first+i
    local it=v.items[at]
    local x=7+(i-1)*40
    local hot=it and target("pick"..i,x,116,36,36,tr(it.group.name,it.group.zh),function() v.show(at) end)
    box(x,116,36,36,at==v.index and mint or (hot and lavender or well))
    if it then
      box(x+2,118,32,32,tile)
      image(v.db:image(it),x+2,118,2)
      for j=1,Swap.slots do
        if v.pins[j] and v.pins[j].index==at then box(x+30,116,6,6,gold) end
      end
    end
  end
  button("prev","<",7,159,24,21,false,tr("Previous","上一张"),function()v.move(-1)end)
  button("next",">",34,159,24,21,false,tr("Next","下一张"),function()v.move(1)end)
  button("pin",tr("Pin   F","留作候选  F"),63,159,91,21,false,tr("Keep up to three choices","最多保留三个试换效果"),function()v.pin()end)
  button("compare",tr("Compare","空格对比"),158,159,76,21,v.before,tr("Space toggles the original","空格切换原图与试换效果"),v.compare)
  button("cancel",tr("Cancel","取消"),247,159,55,21,false,tr("Esc restores the original","Esc 取消试换"),function()v.finish(false)end)
  button("apply",v.before and tr("Keep original","保留原图") or tr("Apply swap","确认替换"),306,159,97,21,true,
    tr("Enter keeps what you see","回车保留当前画面"),function()v.finish(true)end)
  local hint=v.notice
  if not hint then for _,b in ipairs(v.targets) do if b.k==v.hover then hint=b.info end end end
  label(hint or tr("1 / 2 / 3 switch picks","按 1、2、3 切换候选"),233,106,hint and gold or dim,"center",180)
end

function Panel.drawAbout(s,g)
  local tr=s.tr
  local box,label,target,button,_,mark=painter(s,g,Panel.aboutWidth,Panel.aboutHeight)
  box(0,0,312,48,well)
  if target("home",0,0,312,48,"",s.home) then box(0,0,312,48,tile) end
  mark("atlas",7,7,1)
  label("PIXEL ATLAS    "..s.version,47,14,text)
  label(s.lite and tr("Starter   /   53,648 sprites","精选库   /   53,648 张素材")
    or tr("Full library   /   1,409,404 sprites","完整图库   /   1,409,404 张素材"),47,34,mint)
  local function link(key,title,x,icon,run)
    local hover=target(key,x,56,144,30,"",run)
    box(x,56,144,30,hover and 0x444e71 or 0x303956)
    mark(icon,x+10,icon=="github" and 65 or 63,1)
    label(title,x+34,71,text)
    label(">",x+130,71,mint)
  end
  link("github","GitHub",9,"github",s.github)
  link("hf","Hugging Face",159,"hf",s.hf)
  button("guide",tr("Guide & library >","教程与图库 >"),9,92,144,24,false,"",s.guide)
  button("updates",tr("Releases >","查看更新 >"),159,92,144,24,true,"",s.updates)
  label(tr("Install updates over your copy. Keep your library.","更新时直接覆盖插件，完整图库可继续用。"),10,132,text,nil,294)
  label(tr("No background downloads. Favorites stay local.","手动下载更新，收藏保存在本机。"),10,149,dim,nil,294)
  box(10,164,292,1,edge)
  label(tr("Sprites by Angais, generated with Krea 2.","原图来自 Angais，由 Krea 2 生成。"),10,178,dim,nil,294)
  label(tr("Check rights before commercial use.","商用前请核查素材许可和第三方权利。"),10,196,dim,nil,294)
end
return Panel
