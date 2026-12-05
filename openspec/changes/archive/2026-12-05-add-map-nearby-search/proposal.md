# Proposal

## Why

租客浏览房源时无法感知房源与自己的空间距离——没有地图、没有定位，也就没法「搜附近」。看房决策高度依赖地理位置，需要在列表页顶部提供小地图（定位、半径、楼栋标注），点地图楼栋高亮图标即可让下方列表定位筛选到该楼栋房源；同时筛选区补充户型、有无电梯、楼层区间等硬条件，管理端楼栋表单提供地图选点以录入经纬度。

## What Changes

- 引入高德地图 JS API 2.0（动态加载，key 与安全密钥 securityJsCode 走构建配置，域名白名单由运维在高德开放平台配置）
- 房源列表页顶部内嵌小地图：定位点、半径圈（默认 3km，滑块 1~5km 可拖动）、楼栋 marker（圈内有上架房源的楼栋高亮，圈外灰显，所选网格外不标注）；地图视野锁定在所选网格内；点击 marker 使下方列表定位筛选到该楼栋房源，可一键清除
- 小地图下方「社区」网格选择条（横向单选 chips、无「不限」，数据来自后端网格接口）：定位成功后自动选中所在网格（不在任何网格内则选最近并夹取定位点），手动切换网格时定位点移至网格中心并重新检索；定位点始终约束在所选网格内，网格外房源不参与地图与位置检索；无定位时也可手动选网格检索
- 列表项展示「距你 xx km」，获取到定位时默认按距离升序
- 筛选区新增：户型多选（单间/一室一厅/两室一厅/三室一厅/三室两厅/四室及以上）、有无电梯、可接受楼层区间；定位或网格列表不可用时地图回落默认视图
- 定位获取：微信小程序 web-view 内走 JS-SDK `wx.getLocation`（jweixin + 后端签名接口），非微信浏览器走 `navigator.geolocation` 兜底，全部失败则提示并可手动查看全部房源
- 小程序壳 `app.json` 增加 `permission.scope.userLocation` 与 `requiredPrivateInfos: ["getLocation"]`（壳需重新提审，小程序后台隐私保护指引声明「位置信息」用途）
- 管理端：楼栋表单内嵌地图选点录入经纬度；房源表单户型改为枚举下拉并新增楼层输入

## Capabilities

### New Capabilities

- `nearby-map-search`: 租客端地图定位与周边检索交互：定位获取（JS-SDK/浏览器）、社区网格选择与约束（选择条、自动选中、夹取、相机锁定）、小地图渲染（高德）、半径滑块、楼栋 marker 与列表联动筛选

### Modified Capabilities

- `property-browsing`: 列表筛选交互扩展（户型/电梯/楼层区间）、距离展示与距离排序
- `property-management`: 房源表单户型枚举下拉与楼层字段
- `building-management`: 楼栋表单地图选点录入经纬度

## Impact

- 前端：`PropertyList.vue`（小地图+社区网格选择条+筛选区+距离展示）、`PropertyForm.vue`（户型枚举+楼层）、`BuildingForm.vue`（地图选点）、`api/index.ts`（新参数与新接口：listGrids/listBuildingMap/getJsSdkConfig）、新增地图组件与高德 loader、网格纯函数工具
- 小程序壳：`miniprogram/app.json`（权限声明）→ 提审
- 依赖：高德 JS API（CDN 动态加载，无 npm 依赖）
- 运维：高德开放平台申请 JS API key + securityJsCode，白名单配置 `qingtinkanfang.com` 与本地调试域名；小程序后台配置用户隐私保护指引（位置信息）；后端 t_system_config 配置 map.grids 社区网格边界（后端缺省有默认网格兜底）
