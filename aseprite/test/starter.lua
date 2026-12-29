local dir=app.params["extension"] or ".local/aseprite/starter"
local atlas=dofile(app.fs.joinPath(dir,"atlas.lua"))
local db=atlas.open(dir)
local full=atlas.open(".local/aseprite/package")
assert(#db.groups==6194 and db.meta.count==53648)
for i=1,db.meta.count do
  local key=db:key(i)
  assert(db:resolve(key)==i)
  local it=db:item(i)
  local other=full:item(key)
  assert(other.id==it.id and other.group.name==it.group.name and other.cell==it.cell)
end
local file=assert(io.open("src/data/aseprite-tray.json","r"))
local demo=json.decode(file:read("a"))
file:close()
for i=1,#demo do
  local it=db:search("#"..math.tointeger(demo[i].id),0)[1]
  assert(it and it.cell==demo[i].cell and not db:image(it):isEmpty())
end
assert(#db:search("slime",0)==72 and #db:search("史莱姆",0)==72)
for _,name in ipairs({"","mine","farm"}) do
  local all,subset=full:search(name,0),db:search(name,0)
  for i=1,24 do assert(all[i].id==subset[i].id,"Starter kit mismatch at "..name.." "..i) end
end
assert(db:search("#28760",0)[1].cell==1414102)
assert(db:search("https://pixelatlas.org/en/explore/?cell=1414102",0)[1].id==28760)
print("PASS",db.meta.count,"favorite keys and",#demo,"website examples")
db:close();full:close()
