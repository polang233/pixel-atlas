local Browser=require("browser")

function init(plugin)
  plugin:newCommand{
    id="PixelAtlasBrowser",title="Pixel Atlas...",group="file_open",
    onclick=function()
      local ok,err=pcall(Browser.open,plugin)
      if not ok then app.alert{title="Pixel Atlas",text=tostring(err)} end
    end
  }
end

function exit(plugin)
  Browser.close()
end
