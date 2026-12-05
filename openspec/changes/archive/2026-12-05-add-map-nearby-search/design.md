# Design

## Context

前端为 Vue3+Vant4 单页应用（history 路由），房源列表页现有关键词/租金区间/出租状态筛选与 van-list 无限滚动分页；无任何地图依赖；小程序壳位于 `miniprogram/`（单页 web-view，app.json 无位置权限声明）。管理端楼栋/房源表单为普通 Vant 表单。动机见 proposal.md - Why。

## Goals / Non-Goals

**Goals:**
- 列表页顶部常驻小地图：定位点、半径圈、楼栋高亮/灰显标注、点击联动列表
- 微信 web-view 内定位走 JS-SDK，浏览器走 navigator，全失败降级默认视图
- 管理端楼栋表单地图选点、房源表单户型枚举下拉与楼层输入

**Non-Goals:**
- 不做独立地图页（地图为列表页内嵌区域）
- 不做 POI 搜索、路径规划、导航与地图聚合
- 不做定位缓存与历史上报

## Decisions

### D1 高德加载：script 动态加载，单例 Promise

封装 `utils/amap.ts`：`loadAMap()` 动态注入 `https://webapi.amap.com/maps?v=2.0&key=...`，加载前设置 `window._AMapSecurityConfig.securityJsCode`；key/securityJsCode 走 `VITE_AMAP_KEY`/`VITE_AMAP_SECURITY_CODE` 构建变量（.env 不入库，本地与生产各一套）。不引入 npm 依赖（高德无官方稳定 npm 包，script 直载可控且仅地图相关组件使用）。

### D2 定位链路：JS-SDK 优先、navigator 兜底、坐标统一 GCJ-02

`utils/location.ts` `getTenantLocation()`：
1. 微信 UA：动态加载 jweixin（`res.wx.qq.com/open/js/jweixin-1.6.0.js`），调用后端签名接口（传 `location.href`，history 路由无 hash 问题）完成 `wx.config({jsApiList:['getLocation']})`，`wx.getLocation({type:'gcj02'})` 直接得到 GCJ-02
2. 非微信：`navigator.geolocation` 得到 WGS84，用公开算法在本地转 GCJ-02 后使用
3. 任一环节失败：resolve(null)，页面进入默认视图（不传 geo 参数，地图默认中心取楼栋坐标均值）

签名接口失败、授权被拒均不阻塞列表浏览。

### D3 小地图组件：NearbyMap.vue，纯受控

props：`buildings`（含坐标/房源数/距离）、`center`（定位点或楼栋均值）、`radiusKm`、`selectedBuildingId`；emit：`select(buildingId)`、`clear`。内部：AMap.Circle 绘制半径圈；楼栋 marker 圈内高亮（品牌橙）、圈外灰显；仅渲染 onShelfCount>0 的楼栋；点击 marker emit select。容器高度固定（约 220px），地图加载后 nextTick 再初始化并 setFitView，避免容器时序问题。

### D4 列表页集成与筛选区扩展

PropertyList.vue 新增状态：`location`、`radiusKm`（默认 3）、`selectedBuildingId`；buildParams 扩展 layout（数组）、hasElevator、floorMin/floorMax、lat/lng/radiusKm、buildingId。有定位时随列表请求带 geo 参数；`radiusKm`、`selectedBuildingId` 变更触发 reload。地图数据独立请求 `GET /api/buildings/map`。筛选区在现有 chips 下新增：户型多选 chips（六枚举）、电梯 chips（全部/有/无）、楼层区间两个数字输入（复用租金区间样式）；选中楼栋时展示可清除的楼栋筛选标签。距离展示：卡片 meta 行追加「距你 xx km」（有定位时）。

### D5 管理端表单改造

- BuildingForm：嵌入 `AMapPicker` 组件（复用 loadAMap，点击放标注、可拖动/清除），提交 `latitude/longitude`（可空）；编辑回显时以既有坐标为中心显示标注
- PropertyForm：`layout` 改为枚举下拉（van-field + van-popup picker 或 select），`floor` 为可选数字输入；编辑回显既有值

### D6 小程序壳权限声明

`miniprogram/app.json` 增加 `"permission": {"scope.userLocation": {"desc": "用于查找您附近的房源"}}` 与 `"requiredPrivateInfos": ["getLocation"]`；小程序后台「用户隐私保护指引」声明位置信息用途（找附近房源）。壳 JS 无需改动（定位在 H5 内完成）。需重新提审。

### D7 网格数据与选择条：后端接口 + 横滚 chips 单选

`GET /api/grids` 返回 `[{name, minLat, maxLat, minLng, maxLng, centerLat, centerLng}]`（后端含默认网格 fail-safe）；列表页小地图下方横向滚动 chips（社区名，单选、无「不限」），选中状态存 `selectedGrid`（name）。对外文案统一「社区」（用户已确认）。

### D8 定位与网格联动：自动选中、夹取、手动切换

`utils/location.ts` 增加纯函数：点在网格内判断、点夹取到网格、距点最近网格选择（配合单测）。`getTenantLocation()` 成功后与网格列表比对：位置在某网格内 → 选中该网格、pin 落真实位置；不在任何网格 → 选中最近网格、夹取到网格内最近点；无定位 → 初始默认视图，用户可手动选网格（pin 落网格中心、按当前半径检索）。手动切换网格：pin→网格中心、清空 `selectedBuildingId`、重新检索。

### D9 地图锁定与裁剪：setLimitBounds + 网格外不渲染

NearbyMap.vue 增加 `grid` prop（边界）：地图初始化/切换网格时 `setLimitBounds` 锁定视野（不可拖出网格）并以网格中心 `setZoomAndCenter`；仅渲染所选网格内楼栋 marker；圈内高亮/圈外灰显逻辑不变。半径圈允许越出网格边界（圈为半径示意，检索结果仍严格按网格内+半径内过滤，后端兜底）。

### D10 检索参数与切换行为

buildParams 增加 `gridKey`（`selectedGrid.name`，geo 模式必带）；`selectedGrid`、`radiusKm`、`selectedBuildingId` 变更均触发 reload；半径滑块保留（默认 3km、1~5km，用户已确认）。网格列表与楼栋地图数据为独立请求（`/api/grids`、`/api/buildings/map`），列表 reload 时顺带重拉网格列表（失败恢复场景）。

### D11 网格获取失败降级

`/api/grids` 失败 → 隐藏网格选择条、地图与 geo 检索不可用（默认视图，不按位置过滤）；重试时机：列表刷新/下拉刷新时顺带重拉。后端 fail-safe 默认网格保证正常时接口必有数据。

## Risks / Trade-offs

- [web-view 内 JS-SDK 权限行为受微信版本与审核影响] → 提审前用开发者工具+体验版真机验证；任一环节失败走 navigator/默认视图，不阻断功能上线
- [高德 key 前端可见] → JS API key 本身即公开设计，依赖 key 域名白名单 + securityJsCode 防滥用；白名单必须覆盖 `www.qingtinkanfang.com` 与本地调试域名
- [WGS84→GCJ-02 本地转换存在米级误差] → 检索半径为千米级，误差可接受
- [地图容器与 van-list 滚动区域并存] → 小地图区域固定高度、非滚动内容，地图拖拽手势与页面滚动手势冲突时以小地图区域边界隔离（touch 事件由 AMap 容器处理）
- [网格边界配置与楼栋坐标不一致] → 楼栋落入网格外则地图与位置检索不可见；管理端录坐标时人工对照网格边界（后端仅提示不拦截）
- [setLimitBounds 与半径圈溢出] → 半径圈允许越出网格（仅示意），检索结果严格按网格内+半径内过滤（后端兜底校验）

## Migration Plan

1. 本地联调：高德申请 dev key（白名单 localhost），`.env.local` 配置构建变量
2. DAILY 联调：后端 DAILY 环境 + 白名单加测试域名；DAILY 配置 map.grids 测试网格
3. 生产：高德生产 key/白名单（`www.qingtinkanfang.com`）、壳提审（app.json+隐私指引）、后端已先行部署（含 map.grids 初始配置）
4. 回滚：前端不传 geo 参数即回退旧行为；壳回滚需重新提审（影响仅定位授权弹窗）；网格列表失败自动降级默认视图

## Open Questions

- 高德 key 与 securityJsCode 由用户在高德开放平台申请后提供（仅影响配置值，不影响实现）
- 户型订正 SQL 依据后端实施时生产 DISTINCT 结果（后端职责）
- 生产 map.grids 各社区网格边界值由用户确认（后端配置，前端无硬编码）
