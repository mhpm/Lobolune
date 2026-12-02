using System.Text;
using DocumentFormat.OpenXml.Packaging;
using DocumentFormat.OpenXml.Wordprocessing;
using UglyToad.PdfPig;
using UglyToad.PdfPig.DocumentLayoutAnalysis.TextExtractor;

namespace Lobolune.Infrastructure.Knowledge;

/// <summary>Obtiene el texto de los archivos que se suben a la base de conocimiento.</summary>
public static class DocumentTextExtractor
{
    public static readonly string[] SupportedExtensions = [".pdf", ".docx", ".txt", ".md", ".csv", ".html", ".htm"];

    public static bool IsSupported(string fileName) =>
        SupportedExtensions.Contains(Path.GetExtension(fileName).ToLowerInvariant());

    /// <summary>Devuelve el texto del archivo; vacío si no tiene texto extraíble (ej. un PDF escaneado).</summary>
    public static async Task<string> ExtractAsync(Stream content, string fileName, CancellationToken cancellationToken)
    {
        // PdfPig y OpenXml necesitan un stream con Seek.
        using var buffer = new MemoryStream();
        await content.CopyToAsync(buffer, cancellationToken);
        buffer.Position = 0;

        return Path.GetExtension(fileName).ToLowerInvariant() switch
        {
            ".pdf" => FromPdf(buffer),
            ".docx" => FromDocx(buffer),
            ".html" or ".htm" => StripHtml(Encoding.UTF8.GetString(buffer.ToArray())),
            _ => Encoding.UTF8.GetString(buffer.ToArray()),
        };
    }

    private static string FromPdf(Stream stream)
    {
        using var document = PdfDocument.Open(stream);
        var text = new StringBuilder();
        foreach (var page in document.GetPages())
        {
            text.AppendLine(ContentOrderTextExtractor.GetText(page));
            text.AppendLine();
        }

        return text.ToString().Trim();
    }

    private static string FromDocx(Stream stream)
    {
        using var document = WordprocessingDocument.Open(stream, isEditable: false);
        var body = document.MainDocumentPart?.Document?.Body;
        if (body is null)
        {
            return "";
        }

        var paragraphs = body.Descendants<Paragraph>()
            .Select(p => p.InnerText.Trim())
            .Where(t => t.Length > 0);

        return string.Join("\n\n", paragraphs);
    }

    private static string StripHtml(string html)
    {
        var withoutScripts = System.Text.RegularExpressions.Regex.Replace(
            html, "<(script|style)[^>]*>.*?</\\1>", " ", System.Text.RegularExpressions.RegexOptions.Singleline | System.Text.RegularExpressions.RegexOptions.IgnoreCase);
        var withBreaks = System.Text.RegularExpressions.Regex.Replace(withoutScripts, "</(p|div|li|h[1-6]|tr|br)>", "\n\n", System.Text.RegularExpressions.RegexOptions.IgnoreCase);
        var text = System.Text.RegularExpressions.Regex.Replace(withBreaks, "<[^>]+>", " ");
        return System.Net.WebUtility.HtmlDecode(text).Trim();
    }
}
