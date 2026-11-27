let display = document.getElementById("display");
const mcuConnectButton = document.getElementById("mcu-connect");
const mcuDisconnectButton = document.getElementById("mcu-disconnect");
const mcuStatus = document.getElementById("mcu-status");
const mcuResult = document.getElementById("mcu-result");
let mcuPort = null;
let mcuReader = null;
let mcuWriter = null;
let mcuReadTask = null;
let pendingMcuRequest = null;

function setMcuComparisonState(state, message) {
  mcuResult.classList.toggle("mcu-failed", state === "failed");
  if (message) mcuStatus.textContent = message;
}

function handleMcuResponse(message) {
  if (message.startsWith("ERR ")) {
    pendingMcuRequest = null;
    mcuResult.textContent = "MCU result: unavailable";
    setMcuComparisonState("failed", `HPS: ${message}`);
    return;
  }

  const response = message.match(/^OK (\d+) (\d+) (-?\d+)$/);
  if (!response) {
    if (pendingMcuRequest && message.startsWith("OK ")) {
      pendingMcuRequest = null;
      mcuResult.textContent = "MCU result: unavailable";
      setMcuComparisonState("failed", `Invalid HPS response: ${message}`);
    }
    return;
  }

  if (!pendingMcuRequest) {
    setMcuComparisonState("failed", "Received an MCU response without a pending request.");
    return;
  }

  const [, sequence, statusText, resultText] = response;
  const actualStatus = Number(statusText);
  const actualResult = Number(resultText);
  const { expectedStatus, expectedResult } = pendingMcuRequest;
  pendingMcuRequest = null;
  mcuResult.textContent = `MCU result: ${actualStatus === 1 ? "DIV0" : actualResult} (seq ${sequence})`;

  if (actualStatus === expectedStatus &&
      (actualStatus !== 0 || actualResult === expectedResult) &&
      (actualStatus !== 1 || actualResult === 0)) {
    setMcuComparisonState("matched", "MCU result matches the browser reference. Ready for the next calculation.");
  } else {
    setMcuComparisonState(
      "failed",
      `MCU result mismatch: expected ${expectedStatus === 1 ? "DIV0" : expectedResult}, ` +
      `received ${actualStatus === 1 ? "DIV0" : actualResult} (status ${actualStatus}).`
    );
    playSFX(errorSFX);
  }
}

function hasBinaryOperator(expression) {
  for (let index = 0; index < expression.length; index++) {
    const character = expression[index];
    if (!"+-*÷".includes(character) || index === 0) continue;

    const previous = expression[index - 1];
    if (!"+-*÷(√".includes(previous)) return true;
  }
  return false;
}

function appendToDisplay(value) {
  const isBinaryOperator = ["+", "-", "*", "÷"].includes(value);
  if (isBinaryOperator) {
    const expression = display.innerText;
    if (value === "-" && (expression === "0" || /[+\-*÷(√]$/.test(expression))) {
      display.innerText = expression === "0" ? "-" : `${expression}-`;
      playSFX(clickSFX);
      return;
    }

    if (/[+\-*÷]$/.test(expression)) {
      display.innerText = expression.slice(0, -1) + value;
      playSFX(clickSFX);
      return;
    }

    if (hasBinaryOperator(expression)) {
      try {
        display.innerText = `${evaluateIntegerExpression(expression)}${value}`;
      } catch {
        display.innerText += value;
      }
      playSFX(clickSFX);
      return;
    }
  }

  const startsExpression = value === "(" || value === "√(";
  if (display.innerText === "0" && (/^\d$/.test(value) || startsExpression)) {
    display.innerText = value;
  } else {
    display.innerText += value;
  }
  playSFX(clickSFX);
}

function clearDisplay() {
  display.innerText = "0";
  playSFX(removeSFX);
}

function backspace() {
  display.innerText = display.innerText.slice(0, -1) || "0";
  playSFX(removeSFX);
}

function handleParentheses(eval_str) {
  let openCount = 0;
  let closeCount = 0;
  // Count open and close parentheses
  for (let char of eval_str) {
    if (char === "(") openCount++;
    if (char === ")") closeCount++;
  }
  // If opens was more than closes, appends closing parentheses
  while (openCount > closeCount) {
    eval_str += ")";
    closeCount++;
  }
  return eval_str;
}

function evaluateIntegerExpression(expression) {
  const input = handleParentheses(expression.replace(/÷/g, "/"));
  let position = 0;

  function requireSafeInteger(value) {
    if (!Number.isSafeInteger(value)) {
      throw new Error("Result exceeds the safe integer range");
    }
    return value;
  }

  function skipWhitespace() {
    while (input[position] === " ") position++;
  }

  function parseExpression() {
    let value = parseTerm();

    while (true) {
      skipWhitespace();
      const operator = input[position];
      if (operator !== "+" && operator !== "-") return value;
      position++;
      const right = parseTerm();
      value = requireSafeInteger(operator === "+" ? value + right : value - right);
    }
  }

  function parseTerm() {
    let value = parseUnary();

    while (true) {
      skipWhitespace();
      const operator = input[position];
      if (operator !== "*" && operator !== "/") return value;
      position++;
      const right = parseUnary();
      if (operator === "/" && right === 0) {
        throw new Error("Division by zero");
      }
      value = requireSafeInteger(operator === "*" ? value * right : Math.trunc(value / right));
    }
  }

  function parseUnary() {
    skipWhitespace();
    const operator = input[position];

    if (operator === "+" || operator === "-") {
      position++;
      const value = parseUnary();
      return operator === "-" ? -value : value;
    }

    if (operator === "√") {
      position++;
      skipWhitespace();
      if (input[position] !== "(") throw new Error("Expected '(' after square root");
      position++;
      const value = parseExpression();
      skipWhitespace();
      if (input[position] !== ")") throw new Error("Expected ')'");
      position++;
      if (value < 0) throw new Error("Square root of a negative number");
      return Math.floor(Math.sqrt(value));
    }

    return parsePrimary();
  }

  function parsePrimary() {
    skipWhitespace();
    if (input[position] === "(") {
      position++;
      const value = parseExpression();
      skipWhitespace();
      if (input[position] !== ")") throw new Error("Expected ')'");
      position++;
      return value;
    }

    const start = position;
    while (/\d/.test(input[position] || "")) position++;
    if (start === position) throw new Error("Expected an integer");
    return requireSafeInteger(Number(input.slice(start, position)));
  }

  if (!/^[\d+\-*/()÷√]*$/.test(input)) {
    throw new Error("Unsupported input");
  }

  const result = parseExpression();
  skipWhitespace();
  if (position !== input.length || !Number.isSafeInteger(result)) {
    throw new Error("Invalid integer expression");
  }
  return result;
}

function parseMcuExpression(expression) {
  const match = expression.match(/^\s*(-?\d+)\s*([+\-*÷])\s*(-?\d+)\s*$/);
  if (!match) {
    throw new Error("MCU mode supports one binary operation with signed 8-bit integers.");
  }

  const operandA = Number(match[1]);
  const operandB = Number(match[3]);
  const operation = { "+": 0, "-": 1, "*": 2, "÷": 3 }[match[2]];
  if (!Number.isInteger(operandA) || !Number.isInteger(operandB) ||
      operandA < -128 || operandA > 127 || operandB < -128 || operandB > 127) {
    throw new Error("MCU operands must be integers from -128 through 127.");
  }
  return { operandA, operandB, operation, symbol: match[2] };
}

async function calculate() {
  if (mcuWriter) {
    if (pendingMcuRequest) {
      mcuStatus.textContent = "Waiting for the current MCU result before sending another request.";
      return;
    }

    try {
      const request = parseMcuExpression(display.innerText);
      let referenceResult;
      if (request.operation === 3 && request.operandB === 0) {
        referenceResult = "DIV0";
      } else {
        referenceResult = evaluateIntegerExpression(
          `${request.operandA}${request.symbol}${request.operandB}`
        );
      }

      display.innerText = String(referenceResult);
      mcuResult.classList.remove("mcu-failed");
      mcuResult.textContent = "MCU result: waiting…";
      pendingMcuRequest = {
        expectedStatus: request.operation === 3 && request.operandB === 0 ? 1 : 0,
        expectedResult: request.operation === 3 && request.operandB === 0
          ? 0
          : Number(referenceResult)
      };
      mcuStatus.textContent = "Request sent. Waiting for the MCU result.";
      await mcuWriter.write(new TextEncoder().encode(
        `${request.operandA} ${request.operandB} ${request.operation}\n`
      ));
    } catch (error) {
      pendingMcuRequest = null;
      mcuResult.textContent = "MCU result: unavailable";
      setMcuComparisonState("failed", error.message);
      playSFX(errorSFX);
      return;
    }
    playSFX(calculateSFX);
    return;
  }

  try {
    display.innerText = evaluateIntegerExpression(display.innerText);

  } catch (error) {
    display.innerText = "Error";
    playSFX(errorSFX);
    setTimeout(clearDisplay, 1500);
  }
  playSFX(calculateSFX);
}

// Connect specific keyboard buttons to the app
document.addEventListener("keydown", (event) => {
const key = event.key;

if (/[0-9+\-*()]/.test(key)) {
appendToDisplay(key);
return; 
}
switch (key) {
  case "/":
    event.preventDefault();
    appendToDisplay("÷");
    break;
    
  case "Enter":
    event.preventDefault();
    calculate();
    break;

  case "Escape":
  case "Delete":
  case "c":
    clearDisplay();
    break;

  case "Backspace":
    event.preventDefault();
    backspace();
    break;

  case "√":
    appendToDisplay("√(");
    break;
}
})
// Import sound effects
const clickSFX = new Audio("../public/sounds/ui/btn-click.wav");
const calculateSFX = new Audio("../public/sounds/ui/btn-calculate.wav");
const errorSFX = new Audio("../public/sounds/ui/error.wav");
const removeSFX = new Audio("../public/sounds/ui/btn-remove.wav");

function playSFX(SFX) {
  SFX.currentTime = 0;
  SFX.play();
}

async function readMcuMessages(port, reader) {
  const decoder = new TextDecoder();
  let pending = "";
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      pending += decoder.decode(value, { stream: true });
      let newline;
      while ((newline = pending.indexOf("\n")) !== -1) {
        const message = pending.slice(0, newline).trim();
        pending = pending.slice(newline + 1);
        handleMcuResponse(message);
      }
    }
  } catch (error) {
    if (mcuPort === port) {
      pendingMcuRequest = null;
      mcuResult.textContent = "MCU result: unavailable";
      setMcuComparisonState("failed", `UART read failed: ${error.message}`);
    }
  } finally {
    reader.releaseLock();
  }
}

mcuConnectButton.addEventListener("click", async () => {
  let selectedPort;
  try {
    if (!navigator.serial) throw new Error("Web Serial is unavailable in this browser.");
    selectedPort = await navigator.serial.requestPort();
    await selectedPort.open({
      baudRate: 115200,
      dataBits: 8,
      stopBits: 1,
      parity: "none",
      flowControl: "none"
    });

    mcuPort = selectedPort;
    mcuReader = selectedPort.readable.getReader();
    mcuWriter = selectedPort.writable.getWriter();
    mcuReadTask = readMcuMessages(selectedPort, mcuReader);
    mcuConnectButton.disabled = true;
    mcuDisconnectButton.disabled = false;
    mcuResult.textContent = "MCU result: —";
    mcuResult.classList.remove("mcu-failed");
    mcuStatus.textContent = "UART connected. Supported MCU input: two signed 8-bit operands and +, −, ×, ÷.";
  } catch (error) {
    let cleanupMessage = "";
    if (selectedPort?.readable || selectedPort?.writable) {
      try {
        if (mcuReader) {
          await mcuReader.cancel();
          await mcuReadTask;
        }
        if (mcuWriter) mcuWriter.releaseLock();
        await selectedPort.close();
      } catch (closeError) {
        cleanupMessage = `; cleanup failed: ${closeError.message}`;
      }
    }
    mcuPort = null;
    mcuReader = null;
    mcuWriter = null;
    pendingMcuRequest = null;
    mcuResult.textContent = "MCU result: unavailable";
    mcuResult.classList.add("mcu-failed");
    mcuStatus.textContent = `UART connection failed: ${error.message}${cleanupMessage}`;
  }
});

mcuDisconnectButton.addEventListener("click", async () => {
  const selectedPort = mcuPort;
  if (!selectedPort) return;
  mcuPort = null;
  pendingMcuRequest = null;
  try {
    await mcuReader.cancel();
    await mcuReadTask;
    mcuWriter.releaseLock();
    await selectedPort.close();
    mcuResult.textContent = "MCU result: —";
    mcuResult.classList.remove("mcu-failed");
    mcuStatus.textContent = "UART disconnected. Local calculator mode.";
  } catch (error) {
    setMcuComparisonState("failed", `UART disconnect failed: ${error.message}`);
  } finally {
    mcuConnectButton.disabled = false;
    mcuDisconnectButton.disabled = true;
    mcuReader = null;
    mcuWriter = null;
  }
});
