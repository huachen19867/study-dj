# 花音电台 · Study DJ

一个可以直接用浏览器打开的网络电台播放器。收录 24 个电台，支持随机播放、分时切台、曲目收藏和定时关闭。

**[下载项目 ZIP](https://github.com/huachen19867/study-dj/archive/refs/heads/main.zip)**，完整解压后用 Chrome 或 Edge 打开文件夹里的 `index.html`。基础播放无需安装 Python 或 Node.js，需要联网收听。

![花音电台自习页](assets/preview-long-hair.jpg)

## 自习与画面动效

点击「自习」可以在 8 个频道中切台或随机播放。推荐阅读时选 [Peaceful Piano](https://www.yourclassical.org/peaceful-piano)，连续做题时选 [Groove Salad](https://somafm.com/groovesalad/)，写作时选 [Deep Space One](https://somafm.com/deepspaceone/)，想听雨天轻音乐时选 [Rain Songs](https://zeno.fm/radio/rain-songs/)。另外四个台为 Fluid、Swiss Classic、Chillsynth 和 Drone Zone。Peaceful Piano 当前只显示电台入口。

切换到自习时不会中断正在收听的直播，点选频道或切到下一台生效。回到「电台」恢复之前的中外筛选。长发人物和海岸背景始终静止。右上角的落花开关默认关闭，开启后仅在播放时飘落花瓣。

## 分类与随机播放

点「全部电台」旁的下拉箭头，选「中」或「外」。选回「全部电台」即可取消筛选。「中」收录《中国风的歌曲》和《天籁之音》，「外」收录 22 个海外台。筛选时已在播放的直播会继续，点选电台或下一台时进入所选分类。收藏和历史保留所有分类，从这里直接点播其他分类的台会取消筛选。

切台模式中可选「18 分钟随机播放」。按当前分类打乱电台顺序，每 18 分钟自动换台，也可以点下一台立即切换，上一台回到之前的电台。一轮不重复，跨轮避免相邻重复。只有两个台时会交替播放。直播中的歌曲顺序由电台决定。浏览器会记住分类和播放模式。

## 听歌和查歌

爱心收藏电台，歌名旁的星标收藏曲目。点歌名会在新标签页用 Bing 搜索曲名和艺人。「最近收听」按本机时间记录最近 500 条，时间表示开始收听或网页检测到换曲的时刻，可能与电台播出时间有少量偏差。没有曲名时只记电台。历史中的收音机键回到当前直播，不能回放旧歌。此前由 Python 播放的内容不会补录。

默认手动切台。右侧还可以选「18 分钟顺序轮换」或「跟随时段」。全部电台按本机时间安排，零点开始深空氛围，早上 6 点古典，9 点低保真，午间 12 点日系流行，下午 2 点游戏原声，5 点放克，晚上 7 点舒缓流行，10 点爵士。筛选后按这些时间在分类内依次选台。右上角可定时停止播放，电脑休眠或浏览器冻结标签页时可能延迟执行。

「外」还包括 [Mission Control](https://somafm.com/missioncontrol/) 的太空氛围和航天通讯录音、[Illinois Street Lounge](https://somafm.com/illstreet/) 的复古休闲乐，以及 [City Poppers](https://zeno.fm/radio/citypoppers/) 的日系都市流行。前两台从 SomaFM 读取曲名，City Poppers 使用 Zeno 曲目接口。

## 入口和网络

直接打开 HTML 无需安装依赖。共 24 个电台。[中国风的歌曲](https://zeno.fm/radio/zhong-guo-feng-de-ge-qu/) 使用 Zeno 实时曲目信息。[天籁之音](https://www.hndt.com/) 使用本地附带的 [hls.js Light 1.7.5](https://github.com/video-dev/hls.js) 播放 MP3 分片，附带[许可](assets/hls-LICENSE.txt)。该直播列表没有逐曲歌名，只记录台名和时间。CINEMIX 使用官网提供的 1825 端口，在部分网络下无法连接。界面会提示手动改听 Soundtrack。

部分电台允许播放，但浏览器无法直接读取歌名。需要 RPGamers、Swiss Jazz、Swiss Classic 等台的曲名时，可双击 [增强播放.cmd](增强播放.cmd)。此入口依赖 Windows 的 pythonw.exe，启动 [radio_web.py](radio_web.py)，只在 127.0.0.1 的 18724 端口提供已列出的资源和电台流，关闭所有增强版页面约两分半后退出。它会从音频流中分离 ICY 曲名，保留原始音频编码。中转连接失败时再让浏览器直接尝试。网页打开期间请勿同时运行多个有声播放器。

收藏、历史和音量保存在浏览器 localStorage。直接打开文件与增强入口的记录各自独立。移动文件、更换浏览器或清除网站数据可能导致旧记录不可见。直播由各台提供，网络、广告、元数据的完整性与延迟取决于服务方。

## 维护

[stations.js](stations.js) 是网页和旧版 Windows 播放器共用的电台表，赋值部分保留严格 JSON 格式。网页按 tile 排列。前 16 个封面来自 4×4 图集，接下来四个使用与电台 ID 同名的 SVG，第 21 至 24 个使用 assets/study.png。画面由 [scene.js](scene.js) 与 [scene.css](scene.css) 控制，新增网页资源需同步登记到增强入口的 FILES。[Lucide](https://github.com/lucide-icons/lucide) 图标取自 1.96.0，附带[许可](assets/lucide-LICENSE.txt)。[metadata.js](metadata.js) 接入 LISTEN.moe 网关、SomaFM、Radio France、laut.fm 和 ICY 标签。浏览器播放逻辑在 [radio.js](radio.js)，布局在 [radio.css](radio.css)。

原有 [study_dj.py](study_dj.py) 启动即播，优先使用 PATH 中的 FFmpeg，也可使用 imageio_ffmpeg。它独立使用 control.json 与 now_playing.json。后者可能残留旧状态，不能据此判断电脑是否正在放歌。[停止听歌.cmd](停止听歌.cmd) 只控制该脚本。网页请用暂停键或关闭标签页。

## 连接与自动恢复

2026-12-23 更新后，请刷新已打开的页面。首次播放失败、缓冲超时或直播中断会自动再试最多两次。手动模式保持选中的频道，两种 18 分钟模式在同台重试用尽后跳到下一台。暂停、定时结束、关闭页面及切台会取消待执行的重连。收听稳定满 30 秒后再次断流可重新获得重试次数。

Edge 播放 MP3 时优先用 Media Source Extensions 分段缓冲。LISTEN.moe 的主流是 Ogg，备用 MP3 不开放跨域读取，Edge 本地 HTML 优先重试主流。遇到持续失败可用增强入口，它可以把同台备用流送进分段缓冲。部分 SomaFM 台会使用官方播放列表中的备用服务器。两种入口都保留浏览器的网络和证书设置。
