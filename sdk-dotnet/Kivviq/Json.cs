using System.Globalization;
using System.Text;

namespace Kivviq;

/// <summary>
/// A tiny JSON writer for flat event objects. It accepts strings, integers and
/// booleans only, and writes pure ASCII (everything else is \u-escaped), so one
/// character is one byte on the wire.
/// </summary>
internal static class Json
{
    public static string Serialize(IReadOnlyDictionary<string, object> obj)
    {
        var sb = new StringBuilder(256);
        sb.Append('{');
        var first = true;
        foreach (var pair in obj)
        {
            if (!first) sb.Append(',');
            first = false;
            WriteString(sb, pair.Key);
            sb.Append(':');
            WriteValue(sb, pair.Value);
        }
        sb.Append('}');
        return sb.ToString();
    }

    private static void WriteValue(StringBuilder sb, object value)
    {
        switch (value)
        {
            case string s:
                WriteString(sb, s);
                break;
            case bool b:
                sb.Append(b ? "true" : "false");
                break;
            case int i:
                sb.Append(i.ToString(CultureInfo.InvariantCulture));
                break;
            case long l:
                sb.Append(l.ToString(CultureInfo.InvariantCulture));
                break;
            default:
                throw new ArgumentException("unsupported JSON value type");
        }
    }

    internal static void WriteString(StringBuilder sb, string text)
    {
        sb.Append('"');
        foreach (var c in text)
        {
            switch (c)
            {
                case '"':
                    sb.Append("\\\"");
                    break;
                case '\\':
                    sb.Append("\\\\");
                    break;
                default:
                    if (c < 0x20 || c > 0x7E)
                    {
                        sb.Append("\\u").Append(((int)c).ToString("x4", CultureInfo.InvariantCulture));
                    }
                    else
                    {
                        sb.Append(c);
                    }
                    break;
            }
        }
        sb.Append('"');
    }
}
