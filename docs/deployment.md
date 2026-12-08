# 正式 HTTPS 部署

網站使用 Node.js 執行登入、餐廳目錄及 AI API，使用者、管理者及餐廳管理三個 SQLite 檔案保存在同一顆持久化磁碟。正式部署使用單一執行個體。

## Windows 免費試用

1. 從 Windows 的 Tailscale 開啟並登入帳號。啟用 Funnel 所需的 MagicDNS、HTTPS 和裝置權限。
2. 執行 `tailscale funnel --bg 8080`，只轉送使用者網站的 8080。保留命令回傳的 HTTPS 網址。
3. 在專案資料夾執行 `Start-Diet.cmd -PublicOrigin "https://你的主機.你的網路.ts.net"`。若已有本機版占用 8080，先關閉原本的網站程序再啟動試用版。帳號及紀錄繼續使用本機 `.runtime`。
4. 在同一個 Google OAuth 用戶端新增「已授權的重新導向 URI」。填入完整 HTTPS 網址並接上 `/api/account/google/callback`。若 OAuth 用戶端仍在測試，只有核准的測試使用者能登入。
5. 從其他網路開啟 HTTPS 首頁，測試一般帳號登入、登出、Google 登入與綁定、預算建議、地圖導航及 AI 功能。確認 8081 管理介面僅能從本機使用。

試用期間要讓電腦保持開機、連網且網站程序持續運作。結束試用時可使用 `tailscale funnel --bg 8080 off` 關閉此轉送。

## 使用自有主機

安裝 Node.js 22.13 以上或 24 LTS，執行 `npm test` 與 `npm start`。以 HTTPS 反向代理提供公開網址，保留原始 `Host` 並將請求轉送到應用程式的 `PORT`。同一台主機的反向代理可搭配 `DIET_HOST=127.0.0.1`，應用程式的 HTTP 連接埠應僅能從反向代理存取。設定 `DIET_PUBLIC_ORIGIN`、持久化的絕對路徑 `DIET_DATA_DIR`、所需的 API 金鑰及 Google OAuth 用戶端。健康檢查使用 `GET /healthz`。

公開網址只有使用者介面。管理介面使用主機本機的 `127.0.0.1:8081/admin/` 與獨立帳號；若從管理者電腦操作，可用主機提供的私人 SSH 通道連入。新部署會建立空白使用者資料庫。既有帳號與紀錄若要搬遷，需由管理者另外備份並私下還原 SQLite 檔案。
