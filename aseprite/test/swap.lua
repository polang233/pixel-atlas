-- Execute with a separate Aseprite -b profile. Includes the real undo stack.
local dir=app.params["extension"] or ".local/aseprite/package"
local function load(name) return dofile(app.fs.joinPath(dir,name..".lua")) end
local db=load("atlas").installed(dir)
local edit,swap=load("edit"),load("swap")
local function tr(en) return en end
local checks=0
local function expect(result,what)
  assert(result,what)
  checks=checks+1
end
local first=db:search("",0)
local original,changed,third=first[1],first[2],first[3]
expect(original.id==28760,"Website example")
expect(not swap.target(tr),"Empty editor")
for _,mode in ipairs({ColorMode.RGB,ColorMode.INDEXED,ColorMode.GRAY}) do
  local doc=Sprite(64,64,mode)
  if mode==ColorMode.INDEXED then
    local colors=Palette(32)
    for i=0,31 do colors:setColor(i,Color(i*8,i*7,i*6)) end
    doc:setPalette(colors)
    doc.transparentColor=7
  end
  local layer=edit.insert(db,original)
  local c=app.cel
  local palette=mode==ColorMode.INDEXED and edit.palette(doc) or nil
  local function convert(item) return edit.convert(db:image(item),mode,palette,doc.transparentColor) end
  local a,b,d=convert(original),convert(changed),convert(third)
  local t=assert(swap.target(tr))
  local info=assert(swap.target(tr,true))
  expect(not info.original and info.frame==t.frame and info.x==24 and info.y==24,"Inspect without keeping cel pixels")
  local old=swap.scene(t).bytes
  expect(swap.scene(info).bytes==old,"Local target matches original")
  local oldData=layer.data
  local oldName=layer.name
  local id=c.image.id
  local function browse(replace)
    replace(b)
    expect(c.image.spec.transparentColor==doc.transparentColor,"Mask color")
    expect(c.image.bytes==b.bytes and swap.scene(t).bytes~=old,"Live preview")
    replace(nil)
    expect(swap.scene(t).bytes==old and c.image.bytes==a.bytes,"Compare original")
    replace(d)
  end
  expect(not swap.run(t,function(replace)
    local v={index=1,tr=tr,pins={}}
    replace(b)
    v.after=swap.scene(t)
    expect(swap.pin(v)==1 and v.pins[1].scene.bytes~=old,"First preview in context")
    expect(not swap.pin(v),"Avoid duplicate")
    v.index=2;replace(d);v.after=swap.scene(t)
    expect(swap.pin(v,3)==3 and v.pins[3].scene.bytes~=v.pins[1].scene.bytes,"Pick a slot")
    local kept=v.pins[3]
    v.index=3;replace(a);v.after=swap.scene(t)
    expect(swap.pin(v)==2 and v.pins[2].scene.bytes==old,"Fill middle slot")
    v.index=4
    expect(not swap.pin(v) and not v.pins[4],"Limit to three")
    v.pins[2]=nil
    v.before=true
    expect(not swap.pin(v) and not v.pins[2],"No hidden candidates while comparing original")
    v.before=false
    expect(swap.pin(v)==2 and v.pins[3]==kept,"Other slot shortcuts stay stable")
  end),"Cancel after pinning")
  expect(c.image.id==id and c.image.bytes==a.bytes,"Canvas intact after pinning")
  expect(not swap.run(t,browse),"Cancel")
  expect(c.image.id==id and c.image.bytes==a.bytes and layer.data==oldData and layer.name==oldName,"Original preserved")
  expect(not pcall(swap.run,t,function(replace) replace(d);error("Test failure") end),"Fail closed")
  expect(c.image.bytes==a.bytes and c.image.id==id,"Failed trial rolled back")
  expect(swap.run(t,function(replace) browse(replace);return d,third end),"Confirm")
  expect(c.image.bytes==d.bytes and c.position==Point(24,24) and #doc.layers==2,"Replaced in place")
  expect(json.decode(layer.data).datasetIndex==third.id,"New source")
  app.undo()
  expect(c.image.bytes==a.bytes and layer.name==oldName and layer.data==oldData,"One undo")
  app.redo()
  expect(c.image.bytes==d.bytes,"One redo")
  app.undo()
  app.undo()
  expect(#doc.layers==1,"Preview has no undo steps")
  doc:close()
end
local doc=Sprite(40,48)
local layer=app.layer
local cel=app.cel
cel.image:drawPixel(1,2,0xff0000ff)
layer.name="Keep my name";layer.data="Personal note"
local old=cel.image.bytes
expect(not swap.target(tr),"Protect large cels")
doc.selection:select(Rectangle(5,6,16,16))
doc.selection:subtract(Rectangle(8,9,1,1))
expect(not swap.target(tr),"Protect irregular selections")
doc.selection:select(Rectangle(5,6,16,16))
local t=assert(swap.target(tr))
local info=assert(swap.target(tr,true))
expect(info.x==5 and info.y==6 and not info.original,"Inspect a selection")
expect(swap.scene(info).bytes==swap.scene(t).bytes,"Selected area rendered on the active frame")
local b=db:image(changed)
expect(swap.run(t,function(preview) preview(b);return b,changed end),"Replace a region")
expect(cel.image:getPixel(1,2)==0xff0000ff and Image(cel.image,Rectangle(5,6,16,16)).bytes==b.bytes,"Protect neighboring pixels")
expect(layer.name=="Keep my name" and layer.data=="Personal note","Protect custom data")
app.undo()
expect(cel.image.bytes==old,"Region undo")
layer.isEditable=false
expect(not swap.target(tr),"Locked")
layer.isEditable=true
layer.isVisible=false
expect(not swap.target(tr),"Hidden")
layer.isVisible=true
doc.selection:deselect()
cel.image=Image(b,Rectangle(1,2,14,12))
cel.position=Point(5,6)
cel.opacity=128
local small=cel.image.bytes
t=assert(swap.target(tr))
expect(t.x==4 and t.y==4,"Center a trimmed cel")
expect(swap.run(t,function(preview) preview(b);return b,changed end),"Replace a trimmed cel")
expect(cel.position==Point(4,4) and cel.opacity==128 and layer.name=="Keep my name" and layer.data=="Personal note","Keep opacity and user metadata")
app.undo()
expect(cel.position==Point(5,6) and cel.image.bytes==small,"Undo trimmed cel")
layer.isContinuous=true
app.command.NewFrame{content="celLinked"}
expect(#layer.cels==2 and layer.cels[1].image.id==layer.cels[2].image.id,"Linked fixture")
expect(not swap.target(tr),"Protect linked frames")
doc:close()
db:close()
print("PASS swap",checks,"checks",db.meta.count,"sprites")
