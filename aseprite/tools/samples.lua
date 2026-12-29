-- Run with aseprite -b --script aseprite/tools/samples.lua after building the catalog.
local db=dofile("aseprite/src/atlas.lua").open(".local/aseprite/package")
local sheet=Image(6*16,16*16,ColorMode.RGB)
local samples={}
for section,q in ipairs({"","farm","mine","slime"}) do
  local rows=db:search(q,0)
  for i=1,24 do
    local item=rows[i]
    sheet:drawImage(db:image(item),Point((i-1)%6*16,((section-1)*4+(i-1)//6)*16))
    samples[#samples+1]={en=item.group.name,zh=item.group.zh,cell=item.cell,id=item.id}
  end
end
sheet:saveAs("public/aseprite-shots/tray.png")
local file=assert(io.open("src/data/aseprite-tray.json","w"))
file:write(json.encode(samples).."\n")
file:close()
db:close()
