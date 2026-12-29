-- Run from the repository root in an isolated Aseprite profile.
local dir=app.params["extension"] or ".local/aseprite/package"
local qa=app.params["out"] or ".local/aseprite/qa"
local function load(name) return dofile(app.fs.joinPath(dir,name..".lua")) end
local db=load("atlas").installed(dir)
local edit=load("edit")
assert(db.meta.count==1409404 and #db.groups==6194)
local checks=0
local function expect(x,note)
  assert(x,note)
  checks=checks+1
end
local first=db:search("",0)
expect(first[1].group.name=="treasure chest","First tray")
local slime=db:search("slime",0)
local zh=db:search("史莱姆",0)
expect(#slime==247 and #zh==#slime,"Bilingual counts")
for i,s in ipairs(slime) do expect(s.cell==zh[i].cell,"Bilingual lookup") end
expect(db:search("blue mushroom",0)[1].id==db:search("蓝色蘑菇",0)[1].id,"Color translation")
expect(db:search("地牢宝箱",0)[1].group.name=="treasure chest","Compound query")
expect(#db:search("xyzxx-no-such-thing-999923",0)==0,"No results")
expect(#db:search("farm",0)>24 and #db:search("矿洞",0)>24,"Kits")
local matches,approx=db:search("glowing abandoned",0)
expect(approx and #matches>0,"Semantic fallback")
local similar=db:search("",0,nil,slime[1])
expect(#similar==#slime-1 and similar[1].id~=slime[1].id,"Related results")
for i=1,17 do
  local group=db:search("",i)
  expect(#group>0,"Style "..i)
  for j=1,#group,97 do expect(group[j].style & (1<<(i-1))~=0,"Style mismatch") end
end
local green=db:search("slime",0,{32,222,75})
local red=db:search("slime",0,{222,32,75})
expect(red[1].idx~=green[1].idx,"Color sorting")
for _,index in ipairs({1,2,db.meta.count,1129538}) do
  local it=db:item(index)
  expect(db:search("#"..it.id,17)[1].idx==index,"Stable ID")
  expect(db:search("https://pixelatlas.org/en/explore/?q=spider&cell="..it.cell.."&style=space",0)[1].idx==index,"Share URL")
end
expect(db:search("#28,760",0)[1].cell==1414102,"Formatted dataset ID")
expect(#db:search("#999999999",0)==0,"Out of range ID")
expect(#db:search("https://example.org/?cell=1414102",0)==0,"Ignore unrelated links")
expect(#db:search("https://pixelatlas.org/explore/?q=slime",0)==0,"Missing cell")
expect(db:search("http://127.0.0.1:5187/explore/?cell=1414102",0)[1].id==28760,"Local preview link")
expect(#db:search("https://pixelatlas.org.evil.invalid/?cell=1414102",0)==0,"Reject look-alike URL")
local layer=edit.insert(db,first[1])
local image=db:image(first[1])
expect(layer.cels[1].image.bytes==image.bytes,"Insertion into a new document")
expect(#app.sprite.layers==1 and app.sprite.width==16 and app.sprite.height==16,"Empty editor")
expect(json.decode(layer.data).datasetIndex==first[1].id,"Provenance")
app.sprite:close()
for _,mode in ipairs({ColorMode.RGB,ColorMode.INDEXED,ColorMode.GRAY}) do
  local doc=Sprite(48,64,mode)
  doc:newEmptyFrame()
  app.frame=2
  local rect=Rectangle(6,12,16,16)
  doc.selection:select(rect)
  local added=edit.insert(db,first[3])
  expect(#doc.layers==2 and added:cel(2).position==Point(6,12),"Frame and selection")
  expect(not added:cel(2).image:isEmpty() and added:cel(2).image.colorMode==mode,"Color mode")
  expect(added:cel(1)==nil,"Other frames unchanged")
  app.undo()
  expect(#doc.layers==1,"One-step undo")
  app.redo()
  expect(#doc.layers==2,"One-step redo")
  doc:close()
end
local mono=edit.convert(image,ColorMode.RGB,{{110,40,200,1}})
for px in image:pixels() do
  local v=mono:getPixel(px.x,px.y)
  expect(app.pixelColor.rgbaA(v)==app.pixelColor.rgbaA(px()),"Alpha preserved")
  if app.pixelColor.rgbaA(v)>0 then expect(app.pixelColor.rgbaB(v)==200,"Palette remap") end
end
local sheet=edit.sheet(db,{table.unpack(first,1,24)},6)
expect(sheet.width==96 and sheet.height==64 and #sheet.layers==24,"Editable sheet")
local file=app.fs.joinPath(qa,"adventure.png")
Image(sheet):saveAs(file)
sheet:saveAs(app.fs.joinPath(qa,"adventure.aseprite"))
local items=edit.loadSheet(file)
expect(app.sprite==sheet and #items==24,"Round trip")
for i,it in ipairs(items) do expect(it.image.bytes==db:image(first[i]).bytes,"Round trip pixels") end
-- Imported game sheets can have intentionally empty slots, columns and rows.
local original=Image(64,48,ColorMode.RGB)
original:drawImage(image,Point(32,0))
original:drawImage(db:image(first[2]),Point(0,16))
local grid=app.fs.joinPath(qa,"sparse-grid.png")
original:saveAs(grid)
local sparse=edit.loadSheet(grid)
local restored=edit.sheet(db,sparse,6)
expect(restored.width==64 and restored.height==48 and #restored.layers==2,"Preserve grid")
expect(restored.layers[1]:cel(1).position==Point(32,0),"Keep original position")
expect(Image(restored).bytes==original.bytes,"Empty slots remain transparent")
restored:close()
app.sprite=sheet
local odd=app.fs.joinPath(qa,"bad-grid.png")
Image(15,17,ColorMode.RGB):saveAs(odd)
local ok=pcall(edit.loadSheet,odd)
expect(not ok and app.sprite==sheet,"Reject bad dimensions without replacing the document")
local n=0
for i=1,db.meta.count,7919 do
  local it=db:item(i)
  expect(db:image(it).width==16,"Random access")
  n=n+1
end
db:close()
print("PASS",checks,"checks",n,"random reads",app.version)
