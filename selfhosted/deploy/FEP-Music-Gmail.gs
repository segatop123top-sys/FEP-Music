// FEP Music · Почтовый шлюз Google Apps Script
// Сюда не нужно вставлять ни пароль, ни секрет сервера.
function doPost(event) {
  function done(sent) {
    return ContentService.createTextOutput(JSON.stringify({sent:sent}))
      .setMimeType(ContentService.MimeType.JSON);
  }
  try {
    if (!event || !event.postData || event.postData.contents.length>1300) return done(false);
    var ticket = JSON.parse(event.postData.contents);
    if (!ticket || !/^[a-f0-9]{64}$/.test(ticket.signature) ||
        typeof ticket.code!=='string' || !/^\d{6}$/.test(ticket.code) ||
        Number(ticket.until)<Date.now()) return done(false);
    var response = UrlFetchApp.fetch('https://REPLACE-WITH-FEP-HOST/api/library', {
      method:'post', contentType:'text/plain', followRedirects:false, muteHttpExceptions:true,
      payload:JSON.stringify({op:'authorizeDelivery',nonce:ticket.nonce,email:ticket.email,
        code:ticket.code,until:ticket.until,signature:ticket.signature})
    });
    if (response.getResponseCode() !== 200) return done(false);
    var m=JSON.parse(response.getContentText());
    if (m.ok!==true || m.to!==ticket.email || m.sender!==Session.getEffectiveUser().getEmail().toLowerCase()
        || !/^[^\s@,;<>]+@[a-z0-9.-]+\.[a-z]{2,63}$/i.test(m.to)
        || MailApp.getRemainingDailyQuota()<1) return done(false);
    MailApp.sendEmail({name:'FEP Music',to:m.to,subject:'Код подтверждения FEP Music',
      body:'Код '+ticket.code+' действует 10 минут. Никому его не сообщай.',htmlBody:m.html});
    return done(true);
  } catch (error) {
    return done(false);
  }
}
