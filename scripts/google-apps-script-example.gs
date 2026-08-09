function doPost(e) {
  try {
    var data = JSON.parse(e.postData.contents || "{}");
    var expectedToken = PropertiesService.getScriptProperties().getProperty("APP_SHEETS_TOKEN");

    if (!expectedToken || data.token !== expectedToken) {
      return ContentService
        .createTextOutput(JSON.stringify({ ok: false, error: "Unauthorized" }))
        .setMimeType(ContentService.MimeType.JSON);
    }

    var ss = SpreadsheetApp.getActiveSpreadsheet();
    var sheet = ss.getSheetByName("Reportes");
    if (!sheet) {
      sheet = ss.insertSheet("Reportes");
      sheet.appendRow([
        "reporteId",
        "fechaReporte",
        "fechaKey",
        "usuario",
        "usuarioEmail",
        "loginAt",
        "camionId",
        "camionEtiqueta",
        "kmInicial",
        "revisoAceite",
        "repusoAceite",
        "repusoAceiteDetalle",
        "revisoAgua",
        "repusoAgua",
        "repusoAguaDetalle",
        "observaciones",
        "estado",
      ]);
    }

    sheet.appendRow([
      data.reporteId || "",
      data.fechaReporte || "",
      data.fechaKey || "",
      data.usuario || "",
      data.usuarioEmail || "",
      data.loginAt || "",
      data.camionId || "",
      data.camionEtiqueta || "",
      data.kmInicial || "",
      data.revisoAceite || "NO",
      data.repusoAceite || "NO",
      data.repusoAceiteDetalle || "",
      data.revisoAgua || "NO",
      data.repusoAgua || "NO",
      data.repusoAguaDetalle || "",
      data.observaciones || "",
      data.estado || "pendiente",
    ]);

    return ContentService
      .createTextOutput(JSON.stringify({ ok: true }))
      .setMimeType(ContentService.MimeType.JSON);
  } catch (error) {
    return ContentService
      .createTextOutput(JSON.stringify({ ok: false, error: String(error) }))
      .setMimeType(ContentService.MimeType.JSON);
  }
}
