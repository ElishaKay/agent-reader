function writeLine(stream, args) {
  const line = args
    .map((arg) => (typeof arg === 'string' ? arg : JSON.stringify(arg)))
    .join(' ');
  stream.write(`${line}\n`);
}

export function createLogger(profile = 'human', jsonOnly = false) {
  const agentLike = profile === 'agent' || jsonOnly;

  const info = (...args) => {
    if (agentLike) {
      writeLine(process.stderr, args);
      return;
    }
    writeLine(process.stdout, args);
  };

  const warn = (...args) => {
    writeLine(process.stderr, args);
  };

  const error = (...args) => {
    writeLine(process.stderr, args);
  };

  const json = (obj) => {
    process.stdout.write(`${JSON.stringify(obj)}\n`);
  };

  const patchConsole = () => {
    if (!agentLike) {
      return () => {};
    }

    const original = {
      log: console.log,
      info: console.info,
      warn: console.warn,
      error: console.error,
    };

    console.log = (...args) => writeLine(process.stderr, args);
    console.info = (...args) => writeLine(process.stderr, args);
    console.warn = (...args) => writeLine(process.stderr, args);
    console.error = (...args) => writeLine(process.stderr, args);

    return () => {
      console.log = original.log;
      console.info = original.info;
      console.warn = original.warn;
      console.error = original.error;
    };
  };

  return {
    info,
    warn,
    error,
    json,
    patchConsole,
    isJsonOnly: agentLike,
  };
}
