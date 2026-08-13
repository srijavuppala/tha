const SECRET_PATTERNS = [
  [/sk-[A-Za-z0-9_-]{12,}/g, "[REDACTED_API_KEY]"],
  [/Bearer\s+[A-Za-z0-9._-]+/gi, "Bearer [REDACTED]"],
  [/\b\d{3}-\d{2}-\d{4}\b/g, "[REDACTED_SSN]"],
  [/\b(?:\d[ -]*?){13,16}\b/g, "[REDACTED_PAN]"]
];

export function redact(value) {
  if (value == null) return value;
  if (typeof value === "string") return redactString(value);
  if (Array.isArray(value)) return value.map(redact);
  if (typeof value === "object") {
    const result = {};
    for (const [key, inner] of Object.entries(value)) {
      const lower = key.toLowerCase();
      if (["password", "token", "secret", "authorization", "accountnumber"].some((k) => lower.includes(k))) {
        result[key] = "[REDACTED]";
      } else if (lower.includes("memberid")) {
        result[key] = redactMemberId(inner);
      } else {
        result[key] = redact(inner);
      }
    }
    return result;
  }
  return value;
}

function redactString(input) {
  let output = input;
  for (const [pattern, replacement] of SECRET_PATTERNS) {
    output = output.replace(pattern, replacement);
  }
  output = output.replace(/member number (\d{2})\d+(\d{1})/gi, "member number $1***$2");
  output = output.replace(/member (\d{2})\d+(\d{1})/gi, "member $1***$2");
  output = output.replace(/Member Number"\s*:\s*"(\d{2})\d+(\d{1})/gi, 'Member Number": "$1***$2');
  output = output.replace(/\/members\/(\d{2})\d+(\d{1})/gi, "/members/$1***$2");
  return output;
}

function redactMemberId(value) {
  const raw = String(value ?? "");
  if (raw.length <= 3) return "***";
  return `${raw.slice(0, 2)}***${raw.slice(-1)}`;
}
