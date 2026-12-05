# Tasks

## 1. 地图与定位基础设施

- [x] 1.1 新增 `utils/amap.ts`：`loadAMap()` 单例 Promise，动态注入高德 JS API 2.0 script，加载前设置 `window._AMapSecurityConfig.securityJsCode`；key/securityJsCode 走 `VITE_AMAP_KEY`/`VITE_AMAP_SECURITY_CODE` 构建变量（.env.local 配置，不入库）。验证：本地页面加载地图无报错、key 生效
- [x] 1.2 新增 `utils/location.ts`：微信 UA 走 jweixin（动态加载 + 后端签名接口传 `location.href` + `wx.getLocation({type:'gcj02'})`），非微信走 `navigator.geolocation` 并本地转换 WGS84→GCJ-02，任一失败 resolve(null)；另含网格纯函数（点在网格内判断、点夹取到网格、距点最近网格选择）。验证：单测覆盖非微信分支、坐标转换（已知坐标点断言）与三个网格纯函数（含四方向越界夹取），微信分支留待 DAILY 真机走查

## 2. 列表页小地图与联动

- [x] 2.1 新增 `NearbyMap.vue` 组件：定位点、AMap.Circle 半径圈、楼栋 marker（圈内高亮品牌橙/圈外灰显，仅渲染所选网格内且有上架房源的楼栋），`grid` prop 驱动 `setLimitBounds` 视野锁定与网格中心 `setZoomAndCenter`，点击 marker emit select、清除 emit clear；容器固定高度，加载后 nextTick 初始化。验证：组件测试渲染楼栋 marker、网格外楼栋不渲染、切换 grid 触发视野重置
- [x] 2.2 PropertyList.vue 集成：定位状态、网格列表请求与「社区」选择条（横滚单选 chips、无「不限」）、定位成功自动选中所在网格（不在任何网格选最近并夹取）、手动切换网格 pin 落中心并清空楼栋筛选、`radiusKm` 滑块（默认 3、范围 1~5）、地图数据请求、`selectedBuildingId` 联动筛选与楼栋标签清除、geo 参数拼装（含 gridKey）、卡片「距你 xx km」展示（有定位时）。验证：页面测试 + 本地走查四态（定位成功选网格/定位在网格外夹取/拒绝后手动选网格/网格列表失败降级）、点 marker 筛选、拖滑块刷新、切网格刷新
- [x] 2.3 api/index.ts：新增 `listBuildingMap`、`getJsSdkConfig`、`listGrids`，`listProperties` 参数扩展（layout/hasElevator/floorMin/floorMax/lat/lng/radiusKm/buildingId/gridKey）。验证：vue-tsc 类型检查通过 + 页面联调

## 3. 筛选区扩展

- [x] 3.1 筛选区新增户型多选 chips（六枚举）、电梯 chips（全部/有/无）、楼层区间两个数字输入，参数拼装与清除恢复。验证：页面测试覆盖组合筛选、清除条件恢复完整列表

## 4. 管理端表单改造

- [x] 4.1 新增 `AMapPicker` 组件（复用 loadAMap）：点击放标注、可拖动、可清除、回显中心与标注。验证：组件测试覆盖选点/清除/回显
- [x] 4.2 BuildingForm 集成地图选点：提交 latitude/longitude（可空），编辑回显既有坐标。验证：表单测试 + 管理端走查（新建选点、编辑改点/清除）
- [x] 4.3 PropertyForm 户型改枚举下拉（六值）、新增楼层可选数字输入，编辑回显。验证：表单测试覆盖枚举选择、楼层留空与填写、编辑回显

## 5. 小程序壳权限声明

- [x] 5.1 `miniprogram/app.json` 增加 `permission.scope.userLocation`（用途描述）与 `requiredPrivateInfos: ["getLocation"]`。验证：开发者工具编译通过；体验版真机走查 getLocation 授权弹窗正常（提审前完成）

## 6. 验证与联调走查

- [x] 6.1 全量单测、vue-tsc 与 build 通过。验证：`npm test` 全绿、`npm run build` 成功
- [x] 6.2 DAILY 联调走查：浏览器验证定位拒绝降级（toast）、社区网格 chip 手动选中/geo 检索、相机锁定与网格外楼栋不显示、半径滑块（3→5km 圈外转圈内）、圈内橙/圈外灰 marker、marker 点击楼栋筛选、户型/电梯/楼层组合筛选、管理端户型 picker（6 枚举）与楼层表单；2026-12-05 高德账号完成企业认证（免费配额 JS 图面初始化 3000万/月），复走管理端 AMapPicker（地图加载/清除选点/点图选点）与租客端全链路（网格 chip→geo 检索、半径 3→5km、marker 楼栋筛选与清除）全部通过；微信壳内定位留待生产域名阶段验证

## Workflow follow-up

- ~~高德开放平台申请 JS API key + securityJsCode，白名单配置 `www.qingtinkanfang.com` 与本地调试域名~~（key 已配置于 .env.local；2026-12-05 账号完成企业认证，免费配额 3000万/月 JS 图面初始化，10044 超限已解决；生产白名单仍需加 `www.qingtinkanfang.com`）
- 小程序后台配置用户隐私保护指引（位置信息用途），壳提审
- 后端先行部署（含 map.grids 初始配置）后前端随批发布
