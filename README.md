<h3 align="center">A simple web-based calculator, built with Vanilla JS<br>
    <a href="https://a-partovii.github.io/Web-Calculator/src/web-calculator.html">
        👉Check Online👈
    </a>
</h3>
<br>
<p align="center"> 
    <img src="https://img.shields.io/badge/HTML5-E34F26?logo=html5&logoColor=fff">&nbsp
    <img src="https://img.shields.io/badge/CSS3-1572B6?logo=css3&logoColor=fff">&nbsp
    <img src="https://img.shields.io/badge/JavaScript-F7DF1E?logo=javascript&logoColor=000">
    <br>
    <img width="450" src="https://github.com/user-attachments/assets/72b5389b-2b5a-4f36-a888-05e382b531de"  alt="Preview Picture">
</p>

## DE10-Standard RISC-V mode

The calculator can send one binary operation over Web Serial to the HPS Linux
calculator service. Start the service on the DE10-Standard, serve this
repository from `localhost` or HTTPS, open `src/web-calculator.html`, and click
**Connect MCU**. Use signed 8-bit operands (`-128` through `127`) and `+`, `-`,
`×`, or `÷`. In connected mode the display shows the browser's reference, while a separate
label shows the MCU result returned by HPS. The MCU result label is highlighted
with a red border when the MCU reports an error or the values differ. The MCU
also shows its result as signed decimal on the FPGA's HEX0-HEX5 seven-segment
displays.

The MCU mode sends newline-delimited `A B OP` requests at 115200 baud, where
operation codes are 0 addition, 1 subtraction, 2 multiplication, and 3 signed
division. Parentheses, square root, and expressions with more than one
operation remain available in local calculator mode but are not supported by
the MCU request protocol. The HPS response format is `OK <sequence> <status> <signed-result>`; malformed
requests and transport errors use `ERR ...`.

Web Serial requires a secure context. For local testing, serve the repository
from its root:

```sh
python3 -m http.server 8000
```

Then open `http://localhost:8000/src/web-calculator.html`. Confirm that the
selected USB-UART is not occupied by the HPS Linux console/getty.
