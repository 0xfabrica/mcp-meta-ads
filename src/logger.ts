const KNOWN_SECRET_PATTERNS = [
  /access_token=[^&\s]+/gi,
  /appsecret_proof=[^&\s]+/gi,
  /Authorization:\s*Bearer\s+[^\s]+/gi
];

export function redactString(input: string, secrets: string[]): string {
  let output = input;

  for (const secret of secrets) {
    if (secret) {
      output = output.split(secret).join("[REDACTED]");
    }
  }

  for (const pattern of KNOWN_SECRET_PATTERNS) {
    output = output.replace(pattern, (match) => {
      const separator = match.includes("=") ? "=" : " ";
      return match.slice(0, match.indexOf(separator) + 1) + "[REDACTED]";
    });
  }

  return output;
}

export function redactValue<T>(value: T, secrets: string[]): T {
  if (typeof value === "string") {
    return redactString(value, secrets) as T;
  }

  if (Array.isArray(value)) {
    return value.map((item) => redactValue(item, secrets)) as T;
  }

  if (value && typeof value === "object") {
    const result: Record<string, unknown> = {};
    for (const [key, entry] of Object.entries(value as Record<string, unknown>)) {
      if (/token|secret|authorization|password|proof/i.test(key)) {
        result[key] = "[REDACTED]";
      } else {
        result[key] = redactValue(entry, secrets);
      }
    }
    return result as T;
  }

  return value;
}

export function logSafeError(message: string, error: unknown, secrets: string[]): void {
  const payload =
    error instanceof Error
      ? {
          name: error.name,
          message: error.message,
          stack: error.stack
        }
      : error;

  console.error(message, redactValue(payload, secrets));
}
