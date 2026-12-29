-- The catalog consists of a JSON header, quantized text vectors, 18-byte
-- descriptors grouped by subject and a seekable stream of 16x16 images.
local Atlas = {}
Atlas.__index = Atlas
local unpack, byte = string.unpack, string.byte
local function read(f,n)
  local bytes = f:read(n)
  assert(bytes and #bytes == n, "Pixel Atlas: incomplete catalog")
  return bytes
end

local function norm(s)
  return s:lower():gsub("[%s%p]+"," "):match("^%s*(.-)%s*$")
end

local function decode(file)
  assert(read(file,8) == "PXAT0001", "Pixel Atlas: incompatible catalog")
  local length = unpack("<I4",read(file,4))
  assert(length < 4000000)
  local m = json.decode(read(file,length))
  local self = setmetatable({
    file=file, meta=m, words={}, terms={}, groups={}, cache={}, images={}
  },Atlas)
  assert((m.count==1409404 or (m.fullCount==1409404 and m.count>0 and m.count<1409404)) and #m.subjects==6194)
  self.vectors = read(file, #m.words*256)
  self.index = read(file, m.count*18)
  -- Use the same favorite keys in the two editions, including older installs.
  if m.fullCount then
    self.keys=read(file,m.count*3)
    self.localIndex={}
    for i=1,m.count do self.localIndex[self:key(i)]=i end
  end
  for i,name in ipairs(m.words) do self.words[name]=(i-1)*256 end
  local start = 1
  for i,row in ipairs(m.subjects) do
    local en,zh,n = table.unpack(row)
    local name = norm(en)
    local group = {name=en,zh=zh,key=name,start=start,fullStart=row[4] or start,count=n,word=self.words[name],i=i}
    self.terms[name]=group
    self.terms[zh]=group
    self.groups[i]=group
    start=start+math.tointeger(n)
  end
  assert(start==m.count+1)
  local last=self:item(m.count)
  assert(file:seek("end")>last.offset,"Pixel Atlas: incomplete catalog")
  return self
end

function Atlas:key(idx)
  if self.keys then return (unpack("<I3",self.keys,1+3*(idx-1))) end
  return idx
end

function Atlas:resolve(key)
  if self.localIndex then return self.localIndex[key] end
  if key>0 and key<=self.meta.count then return key end
end

function Atlas.open(dir)
  local file=assert(io.open(app.fs.joinPath(dir,"atlas.dat"),"rb"))
  local ok,result=pcall(decode,file)
  if not ok then file:close();error(result) end
  return result
end

function Atlas.installed(dir)
  local extra=app.fs.joinPath(app.fs.filePath(dir),"pixel-atlas-library")
  if app.fs.isFile(app.fs.joinPath(extra,"atlas.dat")) then
    local ok,db=pcall(Atlas.open,extra)
    if ok and not db.keys then return db end
    if ok then db:close() end
    return Atlas.open(dir),true
  end
  return Atlas.open(dir)
end

function Atlas:close()
  if self.file then self.file:close(); self.file=nil end
end

function Atlas:item(idx,group)
  assert(idx>=1 and idx<=self.meta.count)
  if not group then
    local lo,hi=1,#self.groups
    while lo < hi do
      local mid=(lo+hi+1)//2
      if self.groups[mid].start<=idx then lo=mid else hi=mid-1 end
    end
    group=self.groups[lo]
  end
  local offset,id,cell,style,r,g,b,shape=unpack("<I4I3I3I3BBBI2",self.index,1+18*(idx-1))
  return {idx=idx,group=group,id=id,cell=cell,offset=offset,style=style,r=r,g=g,b=b,shape=shape}
end

function Atlas:image(item)
  if item.image then return item.image end
  local found=self.images[item.idx]
  if found then return found end
  local f=self.file
  assert(f:seek("set",item.offset))
  local n=byte(read(f,1))
  local image=Image(16,16,ColorMode.RGB)
  if n==0 then
    image.bytes=read(f,1024)
  else
    local colors=read(f,4*n)
    local palette={[0]="\0\0\0\0"}
    for i=1,n do palette[i]=colors:sub(4*i-3,4*i) end
    local indices=read(f,256)
    local pixels={}
    for i=1,256 do pixels[i]=palette[byte(indices,i)] end
    image.bytes=table.concat(pixels)
  end
  if #self.cache >= 120 then self.images[table.remove(self.cache,1)]=nil end
  self.images[item.idx]=image
  table.insert(self.cache,item.idx)
  return image
end

local colors={
  red={227,50,53},orange={255,132,44},yellow={255,222,79},green={73,189,84},
  blue={57,124,239},cyan={57,211,224},purple={161,86,227},pink={251,134,181},
  white={225,230,236},black={43,35,53},gold={235,176,46},brown={138,83,41},
}
local cnColors={["红"]="red",["橙"]="orange",["黄"]="yellow",["绿"]="green",["蓝"]="blue",
  ["青"]="cyan",["紫"]="purple",["粉"]="pink",["白"]="white",["黑"]="black",["金"]="gold",["棕"]="brown"}
local kits={
  {"treasure chest","sword","shield","dungeon key","slime","heart crystal",
   "elixir bottle","magic wand","lantern","scroll","helmet","gem",
   "bow and arrow","boots","crown","crystal ball","dagger","coin",
   "treasure map","book","torch","ruby","round bomb","campfire"},
  {"pickaxe","lantern","diamond ore","wooden crate","iron ore","shovel",
   "barrel","torch","ingot","emerald ore","gold bar","treasure chest",
   "gem","campfire","axe","boots","helmet","anvil",
   "mana crystal","compass","sapphire","ruby","bone","quartz crystal"},
  {"strawberry","cherry","lemon","peach","apple","watermelon",
   "pineapple","blueberry","avocado","carrot","pumpkin","pear",
   "tomato","chili pepper","turnip","onion","cabbage","banana",
   "fish","steak","pumpkin pie","basket","chicken","flower pot"},
}
-- Hand-picked opening trays. Each number selects a variant within a subject.
local picks={
  {2,5,7,1,7,5,1,4,5,4,11,10,3,4,1,9,7,5,2,8,5,4,2,1},
  {1,4,4,8,2,5,0,2,5,5,3,6,7,3,8,0,6,4,4,7,9,3,1,5},
  {6,4,3,1,5,2,0,9,4,5,9,1,3,1,3,4,3,5,3,5,4,3,6,2},
}
local kitNames={adventure=1,["冒险"]=1,["废弃矿洞"]=2,["矿洞"]=2,["abandoned mine"]=2,mine=2,
  ["农场"]=3,farm=3,["果园"]=3}
local function distance(a,t)
  return 3*(a.r-t[1])^2+4*(a.g-t[2])^2+2*(a.b-t[3])^2
end
local function byScore(a,b)
  if a.score==b.score then return a.idx<b.idx end
  return a.score<b.score
end
local function bits(n)
  local c=0
  while n~=0 do c=c+1; n=n&(n-1) end
  return c
end

-- Exact subjects and aliases have priority. A phrase without an exact match
-- can use the same bilingual vocabulary as the site, ranked at subject level.
function Atlas:translate(s)
  local aliases=self.meta.aliases
  if aliases[s] then return aliases[s] end
  local out={}
  local i=1
  while i<=#s do
    if byte(s,i)<128 then
      local text=s:match("^[%w ]+",i)
      if text then out[#out+1]=text; i=i+#text else i=i+1 end
    else
      local stop=math.min(#s,i+59)
      while stop>=i and not aliases[s:sub(i,stop)] do stop=stop-1 end
      if stop>=i then out[#out+1]=aliases[s:sub(i,stop)]; i=stop+1
      else i=utf8.offset(s,2,i) or #s+1 end
    end
  end
  return norm(table.concat(out," "))
end

function Atlas:semantic(text)
  local v,terms={},0
  for i=1,256 do v[i]=0 end
  for term in text:gmatch("%S+") do
    local pos=self.words[term] or self.words[(term:gsub("s$",""))]
    if pos and terms<12 then
      terms=terms+1
      for j=1,256 do local x=byte(self.vectors,pos+j); v[j]=v[j]+(x>127 and x-256 or x) end
    end
  end
  if terms==0 then return {} end
  local scores={}
  local data=self.vectors
  for i,g in ipairs(self.groups) do
    if g.word then
      local score=0
      for j=1,256 do
        local x=byte(data,g.word+j)
        score=score+(x>127 and x-256 or x)*v[j]
      end
      scores[#scores+1]={score=-score,idx=i}
    end
  end
  table.sort(scores,byScore)
  local groups={}
  for i=1,12 do groups[i]=self.groups[scores[i].idx] end
  return groups
end

function Atlas:subjects(text)
  local literal=self.terms[text]
  if literal then return {literal} end
  local translated=self:translate(text)
  if translated=="" or #translated==1 then return {} end
  if self.terms[translated] then return {self.terms[translated]} end
  local groups={}
  local tail=translated
  while tail:find(" ",1,true) do
    tail=tail:gsub("^%S+ ","")
    if self.terms[tail] then return {self.terms[tail]} end
  end
  local last=translated:match("([^ ]+)$")
  local singular=last:gsub("s$","")
  if self.terms[singular] then return {self.terms[singular]} end
  for _,g in ipairs(self.groups) do
    if g.key:find(translated,1,true) or g.zh:find(text,1,true) then groups[#groups+1]=g end
  end
  if #groups==0 and #singular>=3 and last~=translated then
    for _,g in ipairs(self.groups) do
      if g.key:find(singular,1,true) then groups[#groups+1]=g end
    end
  end
  if #groups>0 then return groups end
  if #translated<3 then return {} end
  return self:semantic(translated),true
end

-- Website links use atlas cells, while the number printed under a sprite is
-- its original dataset ID. Only parse local coordinates, never fetch a URL.
function Atlas:reference(query)
  local text=query:match("^%s*(.-)%s*$")
  local value,field
  if text:sub(1,1)=="#" then
    value=text:match("^#%s*([%d,]+)$")
    if value then value=value:gsub(",","") end
    field=4
  elseif text:match("^https?://") then
    local host,params=text:match("^https?://([^/]+)/[^?#]*%?([^#]*)")
    local preview=host and (host:match("^127%.0%.0%.1:%d+$") or host:match("^localhost:%d+$"))
    if not preview and host~="pixelatlas.org" and host~="www.pixelatlas.org"
       and host~="polang233-pixel-atlas-demo.static.hf.space" then return {} end
    value=("&"..params.."&"):match("&cell=(%d+)&")
    field=7
  else return nil end
  local n=tonumber(value)
  if not n or n>0xffffff then return {} end
  local needle=string.pack("<I3",n)
  local at=1+field
  repeat
    local pos=self.index:find(needle,at,true)
    if not pos then return {} end
    if (pos-1)%18==field then return {self:item((pos-1)//18+1)} end
    at=pos+1
  until at>#self.index
  return {}
end

function Atlas:search(query,style,target,similar)
  local direct=self:reference(query)
  if direct then return direct,false,true end
  local text=norm(query)
  local mask=style>0 and (1<<(style-1)) or 0
  if not self.terms[text] then
    for word in text:gmatch("%a+") do
      if colors[word] then target=target or colors[word];break end
    end
    local color,rest=text:match("^(%a+) (.+)$")
    if colors[color] then target=target or colors[color]; text=rest end
    local cn=cnColors[text:sub(1,3)]
    if cn and #text>3 then target=target or colors[cn]; text=text:sub(4):gsub("^色","") end
    if not similar then
      local translated=self:translate(text)
      for i,name in ipairs(self.meta.styles) do
        if translated:sub(1,#name+1)==name.." " then
          if style==0 then mask=1<<(i-1) end
          text=translated:sub(#name+2)
          break
        end
      end
    end
  end
  local kit=kitNames[text] or (text=="" and style==0 and 1)
  local groups,approx={},false
  if similar then
    groups={similar.group}
    target={similar.r,similar.g,similar.b}
  elseif kit then
    for _,key in ipairs(kits[kit]) do groups[#groups+1]=assert(self.terms[key],key) end
  elseif text=="" then
    groups=self.groups
  else
    groups,approx=self:subjects(text)
  end
  local results={}
  for slot,group in ipairs(groups) do
    local added=0
    for i=group.start,group.start+group.count-1 do
      local start=1+18*(i-1)
      if (mask==0 or (unpack("<I3",self.index,start+10) & mask)~=0) and (not similar or similar.idx~=i) then
        local item=self:item(i,group)
        added=added+1
        item.score=target and distance(item,target) or added
        if similar then item.score=item.score+bits(item.shape ~ similar.shape)*13500 end
        if kit and not target and not similar and self:key(i)-group.fullStart==picks[kit][slot]*13 then
          table.insert(results,#results-added+2,item)
        else results[#results+1]=item end
      end
    end
  end
  -- A kit reads like a tray of different tools, even when colour-matched.
  if kit and not similar then
    local slots={}
    for i,g in ipairs(groups) do slots[g.i]=i end
    if target then table.sort(results,byScore) end
    local ranks={}
    for _,it in ipairs(results) do
      local key=it.group.i
      ranks[key]=(ranks[key] or 0)+1
      it.score=ranks[key]*#groups+slots[key]
    end
  end
  if #groups>1 or target then table.sort(results,byScore) end
  -- Keep an exact subject's first page varied without hiding other variants.
  if not target and not kit and #groups==1 and #results>24 then
    local front,later,used={},{},{}
    for _,it in ipairs(results) do
      local bucket=(it.r//64)*16+(it.g//64)*4+it.b//64
      if #front<24 and not used[bucket] then
        used[bucket]=true
        front[#front+1]=it
      else later[#later+1]=it end
    end
    for _,it in ipairs(later) do front[#front+1]=it end
    results=front
  end
  return results,approx
end

return Atlas
