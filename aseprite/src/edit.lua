-- All writes to the artist's current sprite are a single undo step.
local Edit={}
local pc=app.pixelColor

-- Read indexed PNGs as a sprite to keep their own palette, never the active
-- document's palette. The source is closed before touching the destination.
function Edit.loadSheet(filename)
  local previous=app.sprite
  local sheet=assert(Sprite{fromFile=filename},"Could not read PNG")
  local ok,results=pcall(function()
    local w,h=sheet.width,sheet.height
    assert(w%16==0 and h%16==0,"Use a grid of 16 x 16 tiles.")
    assert(w*h<=256*1024,"Import up to 1,024 tiles at a time.")
    local flat=Image(w,h,ColorMode.RGB)
    flat:drawSprite(sheet,1)
    local items={layout={columns=w//16,rows=h//16}}
    for y=0,h-1,16 do
      for x=0,w-1,16 do
        local img=Image(flat,Rectangle(x,y,16,16))
        if not img:isEmpty() then
          local num=1+y//16*(w//16)+x//16
          items[#items+1]={image=img,slot=num,group={name="Tile "..num,zh="图块 "..num},style=0}
        end
      end
    end
    assert(#items>0,"No visible tiles found.")
    return items
  end)
  sheet:close()
  if previous then app.sprite=previous end
  if not ok then error(results) end
  return results
end

-- Snapshot the destination palette once for an optional RGB recolor. Indexed
-- documents always use their own palette and reserve the transparent index.
function Edit.palette(spr)
  assert(spr,"Open a sprite with a palette first.")
  local result={}
  local palette=spr.palettes[1]
  local frame=app.sprite==spr and app.frame and app.frame.frameNumber or 1
  for i=2,#spr.palettes do
    if spr.palettes[i].frameNumber>frame then break end
    palette=spr.palettes[i]
  end
  for j=0,#palette-1 do
    local c=palette:getColor(j)
    if c.alpha>0 and (spr.colorMode~=ColorMode.INDEXED or j~=spr.transparentColor) then
      result[#result+1]={c.red,c.green,c.blue,j}
    end
  end
  assert(#result>0,"The destination palette needs at least one visible color.")
  return result
end

function Edit.convert(img,mode,palette,transparent)
  if mode==ColorMode.RGB and not palette then return img end
  local result=Image(ImageSpec{width=16,height=16,colorMode=mode,
    transparentColor=mode==ColorMode.INDEXED and transparent or 0})
  local byColor={}
  for p in img:pixels() do
    local value=p()
    local mapped=byColor[value]
    if not mapped then
      local a=pc.rgbaA(value)
      local r,g,b=pc.rgbaR(value),pc.rgbaG(value),pc.rgbaB(value)
      if palette and a>0 then
        local best,chosen=math.huge
        for _,c in ipairs(palette) do
          local d=3*(c[1]-r)^2+4*(c[2]-g)^2+2*(c[3]-b)^2
          if d<best then chosen=c;best=d end
        end
        r,g,b,mapped=table.unpack(chosen)
      end
      if mode==ColorMode.GRAY then mapped=pc.graya((r*30+g*59+b*11)//100,a)
      elseif mode==ColorMode.RGB then mapped=pc.rgba(r,g,b,a)
      elseif a<128 then mapped=transparent end
      byColor[value]=mapped
    end
    result:drawPixel(p.x,p.y,mapped)
  end
  return result
end

local function describe(layer,item)
  layer.name=item.group.name..(item.id and (" #"..item.id) or "")
  if item.id then
    layer.data=json.encode{source="Pixel Atlas",datasetIndex=item.id,cell=item.cell,
      url="https://pixelatlas.org/en/explore/?cell="..item.cell}
  end
end

function Edit.insert(db,item,preview)
  local img=preview or db:image(item)
  local spr=app.sprite
  local created=not spr
  if not spr then spr=Sprite(16,16,ColorMode.RGB) end
  local frame=app.frame.frameNumber
  local box=spr.selection.isEmpty and Rectangle(0,0,spr.width,spr.height) or spr.selection.bounds
  local x,y=box.x+(box.width-16)//2,box.y+(box.height-16)//2
  local converted=Edit.convert(img,spr.colorMode,spr.colorMode==ColorMode.INDEXED and Edit.palette(spr) or nil,spr.transparentColor)
  local layer
  app.transaction("Insert Pixel Atlas sprite",function()
    layer=created and spr.layers[1] or spr:newLayer()
    describe(layer,item)
    spr:newCel(layer,frame,converted,Point(x,y))
  end)
  app.layer=layer
  app.refresh()
  return layer
end

function Edit.sheet(db,items,columns,palette)
  assert(#items>0 and #items<=1024 and columns>=1)
  -- A source PNG may have empty slots or trailing rows. Their coordinates
  -- still matter to a game that references its tiles by index.
  local layout=items.layout
  columns=layout and layout.columns or math.min(#items,columns)
  local rows=layout and layout.rows or math.ceil(#items/columns)
  local images={}
  for i,it in ipairs(items) do images[i]=Edit.convert(db:image(it),ColorMode.RGB,palette) end
  local spr=Sprite(columns*16,rows*16,ColorMode.RGB)
  app.transaction("Build Pixel Atlas sheet",function()
    for i,it in ipairs(items) do
      local layer=i==1 and spr.layers[1] or spr:newLayer()
      describe(layer,it)
      local slot=(layout and it.slot or i)-1
      spr:newCel(layer,1,images[i],Point(slot%columns*16,slot//columns*16))
    end
  end)
  app.refresh()
  return spr
end
return Edit
