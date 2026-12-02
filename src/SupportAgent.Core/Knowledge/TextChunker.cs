using System.Text;
using System.Text.RegularExpressions;

namespace SupportAgent.Core.Knowledge;

/// <summary>
/// Divide un documento en fragmentos para generar embeddings. Agrupa párrafos
/// completos hasta <c>maxChars</c>; los párrafos más largos se cortan con solapamiento.
/// </summary>
public static partial class TextChunker
{
    public static IReadOnlyList<string> Split(string text, int maxChars = 1200, int overlap = 150)
    {
        ArgumentOutOfRangeException.ThrowIfLessThanOrEqual(maxChars, overlap);

        var chunks = new List<string>();
        var current = new StringBuilder();

        void Flush()
        {
            if (current.Length > 0)
            {
                chunks.Add(current.ToString());
                current.Clear();
            }
        }

        var paragraphs = ParagraphSeparator()
            .Split(text.Replace("\r\n", "\n"))
            .Select(p => p.Trim())
            .Where(p => p.Length > 0);

        foreach (var paragraph in paragraphs)
        {
            if (paragraph.Length > maxChars)
            {
                Flush();
                for (var start = 0; ; start += maxChars - overlap)
                {
                    var length = Math.Min(maxChars, paragraph.Length - start);
                    chunks.Add(paragraph.Substring(start, length));
                    if (start + length >= paragraph.Length)
                    {
                        break;
                    }
                }

                continue;
            }

            if (current.Length + paragraph.Length + 2 > maxChars)
            {
                Flush();
            }

            if (current.Length > 0)
            {
                current.Append("\n\n");
            }

            current.Append(paragraph);
        }

        Flush();
        return chunks;
    }

    [GeneratedRegex(@"\n\s*\n")]
    private static partial Regex ParagraphSeparator();
}
