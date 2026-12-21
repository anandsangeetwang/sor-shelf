/* SoR 書櫃設定：只有這個檔需要依你的帳號修改 */
window.SOR_CONFIG = {
  /* Google 用戶端 ID（可沿用瑜珈計時器那一個）。還沒填時，登入畫面會改成直接輸入 email 的測試模式 */
  GOOGLE_CLIENT_ID: "__GCID__",
  /* 這個書櫃放在哪個 GitHub repo（管理頁上架、下架、加學生時會推到這裡） */
  REPO: "anandsangeetwang/sor-shelf",
  BRANCH: "main",
  /* 練習工具：sor-apps 的三個工具 */
  TOOLS: [
    { name: "牛轉盤", url: "https://sor-niu.web.app/", desc: "用聲調轉盤練重音，用音素轉盤練子音＋母音組合，附真人錄音。" },
    { name: "英文口說一點通", url: "https://sor-tone.web.app/", desc: "輸入英文句子，每個字變成方塊並標出語調。" },
    { name: "生活應用 300 句", url: "https://sor-life.web.app/", desc: "300 句日常英文，正常速度和慢速音檔，跟著唸。" },
    { name: "蕭博士 SoR 練習工具首頁", url: "https://sor-apps.web.app/", desc: "上面三個工具的入口頁。" }
  ],
  LINKS: [
    { name: "SoR YouTube 頻道", url: "https://www.youtube.com/@MiParty", desc: "SoR 教學影片。" },
    { name: "SoR 官方網站", url: "https://www.milinguall.com/", desc: "蕭博士 SoR 美語：課程、教材、點讀筆下載。" }
  ]
};
