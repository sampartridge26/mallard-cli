// Single source of truth for CLI exit codes. Any command that returns an
// exit code does so through this object — never as a raw number literal.

export const ExitCode = {
  /** Command completed as intended. */
  Success: 0,
  /** Unexpected, unhandled failure. */
  GeneralError: 1,
  /** Bad arguments, invalid user input, or a non-TTY context. */
  UserError: 2,
  /** Config file could not be read, written, or had invalid state. */
  ConfigError: 3,
  /** Network call failed or the API rejected the token. */
  NetworkError: 4,
} as const;

export type ExitCodeValue = (typeof ExitCode)[keyof typeof ExitCode];
