// Shows the shared Print page on its own, with the small helpers that a product's File area supplies.
(() => {
  "use strict";

  function make(tag, { text, ...properties } = {}, children = []) {
    const element = Object.assign(document.createElement(tag), properties);
    if (text !== undefined) element.textContent = text;
    element.append(...children.filter(Boolean));
    return element;
  }

  function icon(name, size = 19) {
    const drawing = document.createElementNS(
      "http://www.w3.org/2000/svg",
      "svg",
    );
    drawing.setAttribute("viewBox", "0 0 24 24");
    drawing.setAttribute("width", size);
    drawing.setAttribute("height", size);
    const line = document.createElementNS("http://www.w3.org/2000/svg", "path");
    line.setAttribute("d", "M6 3h8l4 4v14H6zM14 3v4h4");
    drawing.append(line);
    return drawing;
  }

  const twoLines = (caption, note) =>
    make("span", {}, [
      make("b", { text: caption }),
      note && make("small", { text: note }),
    ]);
  const page = window.BrightdeskPrintPage.create(
    { subject: () => "Printing check" },
    { make, icon, twoLines },
  );
  document.getElementById("area").append(page.root);
  window.printPage = page;
})();
