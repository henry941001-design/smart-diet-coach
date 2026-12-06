# 智能飲控｜AI 多模態飲食互動教練

拍照記錄這一餐，協助選擇下一餐。
課程專題：AI 技術 × 產業應用（健康）
團隊：劉威昀・郭庭佑・吳瑞豐

## 專案內容

| 路徑 | 說明 |
| --- | --- |
| `index.html` | 記餐、日期查詢、週報、月報、推薦下一餐與目標設定 |
| `catalog.js` | 台科大、臺大與公館周邊 30 間餐廳及台灣常見食物別名 |
| `server.mjs` | 提供網頁，以及選用的 Gemini 辨識、AI 教練和 Geoapify 店家搜尋 |
| `intro/` | 專案介紹網站（依簡報講稿整理），含 Demo 示意 |

解壓縮後，可直接開啟 `index.html`。查表、手動記餐、報表、店家清單、地圖連結與程式排序理由都能直接使用。

## 核心流程

1. **設定目標**：每日熱量、蛋白質、預算、步行時間、飲食偏好
2. **拍照與確認**：AI 辨識食物與份量，使用者確認後才記錄
3. **更新當日紀錄**：營養數值由內建營養表計算，不由 AI 直接產生
4. **推薦與導航**：依今日剩餘熱量與蛋白質、預算排序，並開啟 Google 地圖搜尋附近店家

## 在 Windows 開啟照片辨識與線上店家搜尋

安裝 Node.js 22 以上。在 Windows 可雙擊 `Start-Diet.cmd`，或在含有 `server.mjs` 的資料夾開啟 PowerShell，執行下列指令（Windows 預設會擋下直接執行 `.ps1`，所以要加上 `-ExecutionPolicy Bypass`）。兩種方式都會依序詢問 Gemini 與 Geoapify 金鑰，不用的按 Enter 跳過。可從 [Google AI Studio API Keys](https://aistudio.google.com/api-keys) 建立 Gemini 金鑰，並在啟動提示中貼上。要固定儲存在本機時，可在不分享的 `.env` 設定 `GEMINI_API_KEY`。

~~~powershell
powershell -ExecutionPolicy Bypass -File .\start-live.ps1
~~~

伺服器只接受從 `127.0.0.1` 或 `localhost` 開啟。若要讓同一區網的手機連線，需同時設定 `DIET_HOST=0.0.0.0` 和 `DIET_ALLOWED_HOSTS=你的電腦 IP`，並留意金鑰額度會被區網內的人使用。

瀏覽器開啟 <http://127.0.0.1:8080>。照片或文字會在按下「AI 辨識」後送至 Gemini，線上店家查詢會在按下「搜尋地圖」後送至 Geoapify。兩組金鑰可獨立設定。Gemini 預設使用 `gemini-3.1-flash-lite`。未設定 Gemini 時，輸入例如「炸蝦天婦羅 120g，無糖豆漿 300ml」可用內建文字查表。未設定 Geoapify 時，可搜尋 30 間預載店家，再用 Google 地圖連結查詢其他店家。按 `Ctrl+C` 可關閉程式。

一般瀏覽器的自訂餐點和紀錄保存在該瀏覽器，原本的 Claude 介面若提供相關功能，仍可使用其辨識與雲端儲存。直接開檔、用 GitHub Pages、用本機伺服器屬於不同瀏覽器來源，紀錄各自保存。介紹頁可從 <http://127.0.0.1:8080/intro/> 開啟。

## 資料說明

- 營養表 `FOODS` 為常見食物每 100 g（飲料每 100 ml）熟重的**約略值**，正式使用前請以[衛福部食品營養成分資料庫](https://consumer.fda.gov.tw/Food/TFND.aspx)校正。
- 炸蝦天婦羅、丼飯或便當等新增品項採一般做法估算。食材、醬汁和油量會隨餐點變化，可在記錄時調整品項、份量或輸入店家營養標示。
- 套餐 `TEMPLATES` 的價格為台灣常見價位估計。
- 預載店家依據 [COSCUP 台科大餐飲指南](https://coscup.org/NTUST-Foodlist/)、[臺大餐飲資訊](https://meals.ntu.edu.tw/restaurant/index)及公館各店公開資料整理。校園地址以校內地標區分。店家選單可直接開啟地圖，餐點、價格和步行時間在登錄時填寫，營養資料可選填。營業時間及價格依店家公告為準。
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
