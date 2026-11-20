class FormControl extends HTMLElement {
  static formAssociated = true;

  constructor() {
    super();
    this.internals = this.attachInternals();
  }
}

customElements.define("form-control", FormControl);

const form = document.createElement("form");
const control = document.createElement("form-control");
control.setAttribute("name", "custom");
control.internals.setFormValue("custom-value");
form.append(control);
document.body.append(form);

if (new FormData(form).get("custom") !== "custom-value") {
  throw new Error("custom element form value was not included in FormData");
}

control.internals.setFormValue(null);
if (new FormData(form).has("custom")) {
  throw new Error("null custom element form value was included in FormData");
}
