# 智能飲控｜AI 多模態飲食互動教練

## 線上試用

[開啟智能飲控](https://desktop-7jrnv6m.tail97adb7.ts.net/) · [使用說明](USAGE.md)

試用網站由 Windows 電腦提供服務。主機休眠、關機或停止網站時，試用網址會暫停。自行架設請見 [HTTPS 部署說明](docs/deployment.md)。

拍照記錄這一餐，協助選擇下一餐。
課程專題：AI 技術 × 產業應用（健康）
團隊：劉威昀・郭庭佑・吳瑞豐

[功能介紹](FEATURES.md) · [使用說明](USAGE.md)

## 專案內容

| 路徑 | 說明 |
| --- | --- |
| `index.html` | 記餐、日期查詢、週報、月報、推薦下一餐與目標設定 |
| `catalog.js` | 台灣常見食物別名與文字份量設定 |
| `server.mjs` | 提供網頁、店家菜單與選用的 Gemini 辨識及 AI 教練 |
| `data/restaurants.json` | 由維護者管理的餐廳、菜單及來源 |
| `restaurant-db.mjs` | 將菜單載入 SQLite，提供查詢及營養估算 |
| `intro/` | 專案介紹網站（依簡報講稿整理），含 Demo 示意 |

使用者端從本機 Node.js 伺服器開啟，登入後可使用手動記餐、文字查表、報表、推薦與公館餐廳菜單。首次使用可直接在登入頁建立帳號。

## 核心流程

1. **設定目標**：每日熱量、蛋白質、預算、步行時間、飲食偏好
2. **拍照與確認**：AI 辨識食物與份量，使用者確認後才記錄
3. **更新當日紀錄**：營養數值由內建營養表計算，不由 AI 直接產生
4. **推薦與導航**：修改預算立即套用上限。店家連結開啟 Google 地圖的步行路線，地圖可取得裝置位置時，自動以目前位置為起點。

## 在 Windows 開啟照片辨識與公館餐廳

安裝 Node.js 22.13 以上。在 Windows 雙擊 `Start-Diet.cmd`，待伺服器啟動後會自動用這台電腦的預設瀏覽器開啟使用者頁面。試用時請保持啟動視窗開啟。也可以在專案資料夾執行以下 PowerShell 指令。基本功能會直接啟動。可在本機的 `.env` 設定 `GEMINI_API_KEY`，或加上 `-PromptForGeminiKey` 在這次啟動時輸入。

~~~powershell
powershell -ExecutionPolicy Bypass -File .\start-live.ps1
~~~

目前的帳號與管理功能限從伺服器所在電腦，以 `127.0.0.1` 或 `localhost` 開啟。

瀏覽器開啟 <http://127.0.0.1:8080>。照片或文字會在按下「AI 辨識」後送至 Gemini，預設模型為 `gemini-3.1-flash-lite`。未設定 Gemini 時仍可使用內建文字查表和公館餐廳資料。按 `Ctrl+C` 可關閉程式。

`127.0.0.1` 只會連到啟動伺服器的那台電腦。請在同一台電腦使用 Chrome 或 Edge 開啟，並以啟動視窗顯示的連接埠為準。自動化測試可用 `Start-Diet.cmd -NoBrowser` 只啟動伺服器。

登入版將飲食紀錄保存在使用者帳號。舊版曾存在瀏覽器的訪客紀錄不會自動移入帳號。介紹頁可從 <http://127.0.0.1:8080/intro/> 開啟。

## 使用者與管理者

| 入口 | 用途 |
| --- | --- |
| <http://127.0.0.1:8080/> | 首頁顯示登入與註冊。登入後才能使用飲食紀錄、推薦及餐廳查詢。 |
| <http://127.0.0.1:8081/admin/> | 管理者登入後新增、編輯或下架店家與餐點。變更儲存後，使用者重新整理即可看到。 |

在專案資料夾開啟 PowerShell，執行以下指令建立管理者。指令會產生並顯示初始密碼。

```powershell
node setup-admin.mjs manager
```

管理服務只監聽本機，預設使用 8081。可用 `DIET_ADMIN_PORT` 改管理埠。本專案的本機帳號模式使用 HTTP，對外部署帳號功能需另作 HTTPS 與部署設定。

本機資料包含 `.runtime/users.sqlite`、`.runtime/managers.sqlite` 與 `.runtime/catalog.sqlite`。可以在啟動網站和執行管理者設定時使用相同的 `DIET_DATA_DIR` 指定資料位置。備份時請先關閉網站。三個資料庫皆為執行環境資料。

### 啟用 Google 登入

在 Google Cloud 建立類型為「網頁應用程式」的 OAuth 用戶端，並將 `http://127.0.0.1:8080/api/account/google/callback` 加入已授權的重新導向 URI。如果專案的 OAuth 受眾採測試模式，將試用帳號加入測試使用者。詳見 [Google Web Server OAuth 設定](https://developers.google.com/identity/protocols/oauth2/web-server)。

將用戶端 ID 與用戶端密鑰填入專案資料夾內的本機 `.env`，再重新啟動。這兩項是 Google Cloud 的 OAuth 設定。

```dotenv
DIET_GOOGLE_CLIENT_ID=你的 OAuth 用戶端 ID
DIET_GOOGLE_CLIENT_SECRET=你的 OAuth 用戶端密鑰
```

用 `http://127.0.0.1:8080/` 開啟登入頁。若自訂連接埠，用該埠設定已授權的重新導向 URI。要使用 `localhost` 時，可另設 `DIET_GOOGLE_REDIRECT_URI` 為完整的 `http://localhost:8080/api/account/google/callback`，Google Cloud 與瀏覽器也都使用同一個主機名稱。請勿把 `.env`、用戶端密鑰或個人帳號資料提交到 GitHub。

## 資料說明

- 營養表 `FOODS` 為常見食物每 100 g（飲料每 100 ml）熟重的**約略值**，正式使用前請以[衛福部食品營養成分資料庫](https://consumer.fda.gov.tw/Food/TFND.aspx)校正。
- 炸蝦天婦羅、丼飯或便當等新增品項採一般做法估算。食材、醬汁和油量會隨餐點變化，可在記錄時調整品項、份量或輸入店家營養標示。
- 套餐 `TEMPLATES` 的價格為台灣常見價位估計。
- 餐廳資料以捷運公館站直線一公里為查核範圍，含範圍內的校內餐飲。`data/restaurants.json` 是初始資料，管理後台的修改與下架紀錄會寫入本機資料庫。查核清冊中標為歇業的分店會排除。價格未確認的餐點可瀏覽但不進入預算推薦。
- 台科大部分菜單採用 [COSCUP / 麗陽商場【台灣科技大學活動中心第一餐廳】](https://github.com/COSCUP/NTUST-Foodlist) 的 [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) 資料，已轉換欄位並選用一般價格，店家與菜單現況以現場為準。
- 食材份量、密度及計算方法供維護者在 [營養估算方法](docs/營養估算方法.md) 檢視。
- 週報以星期一開始，月報依月曆。平均和達標天數以有紀錄的日子及目前的每日目標計算；熱量落在目標的 80%～110% 才算達標。
- 文字查表可輸入公克、毫升，或「2顆滷蛋」「一碗白飯」這類常見計數單位；計數單位以一般份量換算，記錄前請確認。
- 本服務為一般飲食資訊，不取代醫療專業。

## 一起開發

1. 從 `main` 開新分支：`git checkout -b feature/功能名稱`
2. 修改後提交並推上 GitHub，開 Pull Request
3. 至少一位組員看過再合併

建議分工（依企劃書四個模組）：後端整合、影像與營養、前端介面、推薦與測試。

## 八週規劃

| 週次 | 階段 | 內容 |
| --- | --- | --- |
| 1–2 | 需求與設計 | 資料來源與原型、系統架構 |
| 3–5 | 辨識與紀錄 | 營養估算、每日攝取 |
| 6–7 | 推薦與教練 | 餐廳與導航、工具串接 |
| 8 | 整合與驗證 | 使用者任務、成果展示 |

## 圖片來源

- `intro/photo.jpg`：Wenbin Sia / Unsplash（https://unsplash.com/photos/people-taking-photos-of-food-at-a-cafe-table-Fnhd7Ndr4p8）
- `intro/demo.jpg`：AI 生成的概念介面，店家、地圖與數值皆為示意
