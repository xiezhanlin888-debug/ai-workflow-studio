# AI 工作流工坊（Web / PWA / Android）

手机端节点式 AI 绘画工作流：拖拽连线、云端模型出图与出视频、模型库自主拉取，全中文。

当前版本包含：

- `web/`：可直接部署的网页版（纯静态，PWA，可离线打开界面）
- `android/`：WebView 安卓工程，把同一套网页打进 APK
- `.github/workflows/build-apk.yml`：推送后自动构建 APK 并发布 Release

---

## 一、网页版怎么跑

本地预览需要起一个 HTTP 服务（不能直接双击 html，Service Worker 需要 https/localhost）：

```bash
cd web
python3 -m http.server 8080
# 打开 http://localhost:8080
```

部署到任意静态托管即可：

- Vercel / Netlify / Cloudflare Pages：根目录填 `web`
- GitHub Pages：把 `web/` 作为发布目录

手机上用 Chrome / Safari 打开后，可以「添加到主屏幕」，就是一个接近原生体验的 PWA。

---

## 二、配置云端模型

1. 右上角 ⚙ → 选服务商（硅基流动 / 智谱 / 百炼 / OpenAI / 自定义）
2. 填写 API 密钥、Base URL（到 `/v1` 为止）
3. 点「测试连接」；成功后到「模型库」→「拉取云端模型列表」→ 把某个模型设为「图像」或「文本」
4. 回到画布 →「运行」

密钥只存在浏览器 `localStorage`，不会上传到任何第三方（除了你配置的模型服务商）。

### 文本用 DeepSeek、出图用别家

DeepSeek 只有文本模型（`deepseek-chat` / `deepseek-reasoner`），**没有图像和视频生成**。应用把两套接口拆开了：

1. 设置 → 「图像接口」：指向能出图的服务商（智谱 `https://open.bigmodel.cn/api/paas/v4`、硅基流动 `https://api.siliconflow.cn/v1`、百炼等），填对应密钥与图像模型
2. 设置 → 「文本接口」：点「一键填 DeepSeek 地址」，密钥填 DeepSeek 的 Key，文本模型保持 `deepseek-chat`
3. 「AI 文本」节点会用 DeepSeek 扩写/翻译，出图仍走图像服务商

两处留空都会回退到最上面的主接口。硅基流动已确认开放 CORS（`Access-Control-Allow-Origin: *`），网页版可直连。

### 关于 CORS（网页版必看）

浏览器直连第三方 API 时，如果服务商不允许跨域，会报 CORS 错误。解决办法：

1. 换允许浏览器调用的服务商；或
2. 部署一个转发代理，把 Base URL 指向代理。例如 Vercel Serverless：

```js
// api/proxy/[...path].js
export const config = { api: { bodyParser: false } };

export default async function handler(req, res) {
  const target = "https://api.siliconflow.cn/v1/" + (req.query.path || []).join("/");
  const upstream = await fetch(target, {
    method: req.method,
    headers: {
      "Content-Type": "application/json",
      Authorization: req.headers.authorization || "",
    },
    body: req.method === "GET" ? undefined : req,
  });
  res.status(upstream.status);
  upstream.headers.forEach((v, k) => {
    if (!["content-encoding", "transfer-encoding"].includes(k)) res.setHeader(k, v);
  });
  res.send(Buffer.from(await upstream.arrayBuffer()));
}
```

然后 Base URL 填 `https://你的域名/api/proxy`。

---

## 三、安卓 APK

### 已配置好自动构建

`.github/workflows/build-apk.yml` 会在 push 到 `main` 时：

1. 安装 JDK 17 + Gradle 8.7
2. 执行 `gradle -p android assembleDebug`
3. 上传 APK 工件
4. 创建 Release，附带 `app-debug.apk`

在仓库的 **Actions → Build APK** 里看进度；完成后在 **Releases** 里直接下载 APK，传到手机安装（需允许「安装未知来源应用」）。

### 本地构建（需要 Android Studio / SDK）

```bash
cd android
gradle assembleDebug
# 产物：app/build/outputs/apk/debug/app-debug.apk
```

### 工程说明

- WebView 通过 `WebViewAssetLoader` 以 `https://appassets.androidplatform.net/assets/www/` 加载页面（避免 `file://` 的存储与跨域问题）
- 下载图片/视频时，JS 调用 `AndroidSaver.saveBase64` / `saveUrl`，由原生写入系统「下载」目录
- `minSdk 29`（Android 10+），`targetSdk 34`
- 视频播放使用系统 WebView 的解码能力

### 想上架 / 发布正式版

- 生成签名：`keytool -genkey -v -keystore aiflow.jks -keyalg RSA -keysize 2048 -validity 10000 -alias aiflow`
- 在 CI 里用 secrets 注入 keystore，构建 `assembleRelease`
- 或者用 Bubblewrap 把 PWA 打成 TWA（需要 HTTPS 域名 + Digital Asset Links）

---

## 四、功能与边界

**已有**：节点拖拽 / 端口连线 / 双指缩放 / 自动整理 / 提示词扩写 / 图像生成 / 视频生成（异步轮询）/ 模型库拉取 / 运行日志 / 保存图片与视频 / 本地持久化。

**边界**：

- 模型在云端运行，本机不下载权重、不做本地推理（iOS/Android WebView 都不具备 SD 推理能力）
- 视频接口是「提交任务 + 轮询」通用适配，默认给智谱 CogVideoX；其他服务商填自定义地址即可
- 网页版受 CORS 限制，必要时用代理

---

## 五、安全提醒

不要把 GitHub Token、API Key 提交进仓库。

如果 Token 曾经出现在聊天/截图/日志里，请立刻到 GitHub → Settings → Developer settings → Personal access tokens 撤销并重新生成。
