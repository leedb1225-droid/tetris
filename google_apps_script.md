# Google Apps Script Code

Please copy the following code into your Google Apps Script editor (found in the Google Sheet under **Extensions > Apps Script**).

```javascript
function doGet(e) {
  const sheet = SpreadsheetApp.getActiveSpreadsheet().getActiveSheet();
  const data = sheet.getDataRange().getValues();
  
  if (data.length <= 1) {
    return ContentService.createTextOutput(JSON.stringify([])).setMimeType(ContentService.MimeType.JSON);
  }
  
  // Headers: time stamp, name, finish time
  let results = [];
  for (let i = 1; i < data.length; i++) {
    let name = data[i][1];
    let finishTime = data[i][2];
    
    if (!name || finishTime === "") continue; // Skip empty rows

    // If Google Sheets returns a Date object (duration), format it to MM:SS
    if (finishTime instanceof Date) {
      // In Sheets, duration is relative to Dec 30, 1899. 
      // We extract hours, minutes, seconds.
      let hours = finishTime.getHours();
      let minutes = finishTime.getMinutes();
      let seconds = finishTime.getSeconds();
      
      let totalMinutes = hours * 60 + minutes;
      finishTime = Utilities.formatString("%02d:%02d", totalMinutes, seconds);
    }

    results.push({
      timestamp: data[i][0],
      name: name,
      finishTime: finishTime
    });
  }
  
  // Sort by finishTime (Duration)
  results.sort((a, b) => {
    return timeToSeconds(a.finishTime) - timeToSeconds(b.finishTime);
  });
  
  // Return top 3
  const top3 = results.slice(0, 3);
  return ContentService.createTextOutput(JSON.stringify(top3)).setMimeType(ContentService.MimeType.JSON);
}

function doPost(e) {
  try {
    const params = JSON.parse(e.postData.contents);
    const sheet = SpreadsheetApp.getActiveSpreadsheet().getActiveSheet();
    
    // Append: [time stamp, name, finish time]
    sheet.appendRow([
      params.timestamp, 
      params.name, 
      params.finishTime
    ]);
    
    return ContentService.createTextOutput("Success").setMimeType(ContentService.MimeType.TEXT);
  } catch (err) {
    return ContentService.createTextOutput("Error: " + err.message).setMimeType(ContentService.MimeType.TEXT);
  }
}

function timeToSeconds(timeStr) {
  if (!timeStr) return 999999;
  if (typeof timeStr === 'number') return timeStr;
  
  // Handle Date objects if they somehow get passed here
  if (timeStr instanceof Date) {
    return timeStr.getHours() * 3600 + timeStr.getMinutes() * 60 + timeStr.getSeconds();
  }

  const parts = String(timeStr).split(':');
  if (parts.length === 2) {
    const mins = parseInt(parts[0]);
    const secs = parseInt(parts[1]);
    return (isNaN(mins) ? 0 : mins) * 60 + (isNaN(secs) ? 0 : secs);
  }
  if (parts.length === 3) {
    const hours = parseInt(parts[0]);
    const mins = parseInt(parts[1]);
    const secs = parseInt(parts[2]);
    return (isNaN(hours) ? 0 : hours) * 3600 + (isNaN(mins) ? 0 : mins) * 60 + (isNaN(secs) ? 0 : secs);
  }
  const val = parseInt(timeStr);
  return isNaN(val) ? 999999 : val;
}
```

## ⚠️ 주의사항 (가장 중요!)
`GS_URL`에 넣어주어야 할 주소는 구글 시트 주소가 아니라, **배포 후 생성된 "웹 앱 URL"**입니다!

- **잘못된 예 (구글 시트 주소)**: `https://docs.google.com/spreadsheets/d/...` (이걸 넣으면 저장이 안 됩니다!)
- **올바른 예 (웹 앱 URL)**: `https://script.google.com/macros/s/.../exec`

## 🛠️ 문제 해결 체크리스트
저장이 안 된다면 다음을 확인하세요:
1. **배포 설정**: 배포 시 "액세스 권한이 있는 사용자"를 **"모든 사용자(Anyone)"**로 설정했나요?
2. **URL 교체**: `tetris_game.py` 11행과 `app/page.tsx` 34행의 `"YOUR_WEB_APP_URL"`을 실제 생성된 URL로 정확히 바꾸었나요?
3. **시트 권한**: 앱 스크립트가 시트에 접근할 수 있도록 처음 배포 시 뜨는 "권한 승인" 팝업에서 모든 권한을 승인했나요?
