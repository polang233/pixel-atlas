-- Render the four resource-center previews from the same sample and
-- starter catalog used in the guide. Leave the sample file untouched.
local dir="public/aseprite-shots/"
local db=dofile("aseprite/src/atlas.lua").open(".local/aseprite/starter")
local swap=dofile("aseprite/src/swap.lua")
local doc=app.open(dir.."vault.aseprite")
assert(doc.width==96 and doc.height==64 and #doc.layers==2)
app.layer=doc.layers[2]
local target=assert(swap.target(function(en) return en end))
local items=db:search("treasure chest",0)
local scenes=Image(384,64,ColorMode.RGB)
local picks=Image(64,16,ColorMode.RGB)
local before=Image(doc)
local function capture(i)
  scenes:drawImage(Image(doc),Point(i*96,0))
  picks:drawImage(app.cel.image,Point(i*16,0))
end
capture(0)
swap.run(target,function(replace)
  for i,n in ipairs({2,4,8}) do
    replace(db:image(items[n]))
    capture(i)
    print("Pick",i,items[n].id)
  end
end)
assert(before:isEqual(Image(doc)))
scenes:saveAs(dir.."vault-scenes.png")
picks:saveAs(dir.."vault-picks.png")
doc:close()
db:close()
