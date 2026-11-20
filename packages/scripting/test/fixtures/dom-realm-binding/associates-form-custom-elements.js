const form = testDocument.getElementById("form");
const fieldset = testDocument.getElementById("fieldset");
const inside = testDocument.getElementById("inside");
const external = testDocument.getElementById("external");

if (fieldset.elements.length !== 0 || form.elements.length !== 1) {
  throw new Error("undefined custom elements were listed form controls");
}

class FormControl extends HTMLElement {
  static formAssociated = true;

  constructor() {
    super();
    this.internals = this.attachInternals();
    this.formHistory = [];
    this.disabledHistory = [];
    this.resetCount = 0;
    if (this === inside && fieldset.elements.length !== 0) {
      throw new Error("pre-customized element was listed during construction");
    }
  }

  formAssociatedCallback(owner) {
    this.formHistory.push(owner);
  }

  formDisabledCallback(disabled) {
    this.disabledHistory.push(disabled);
  }

  formResetCallback() {
    this.resetCount += 1;
  }
}

customElements.define("x-control", FormControl);

if (
  fieldset.elements.length !== 1 ||
  fieldset.elements[0] !== inside ||
  form.elements.length !== 3 ||
  form.elements.namedItem("control") !== inside ||
  form.elements.namedItem("group") !== external ||
  inside.internals.form !== form ||
  external.internals.form !== form ||
  inside.formHistory.length !== 1 ||
  inside.formHistory[0] !== form ||
  external.formHistory.length !== 1 ||
  external.formHistory[0] !== form
) {
  throw new Error("form-associated custom elements were not associated");
}

inside.setAttribute("name", "renamed");
if (
  form.elements.namedItem("control") !== null ||
  form.elements.namedItem("renamed") !== inside
) {
  throw new Error("form collection did not reflect the name change");
}

external.removeAttribute("form");
if (
  form.elements.length !== 2 ||
  external.internals.form !== null ||
  external.formHistory.length !== 2 ||
  external.formHistory[1] !== null
) {
  throw new Error("form owner removal was not reflected");
}

fieldset.disabled = true;
fieldset.disabled = false;
if (
  inside.disabledHistory.length !== 2 ||
  inside.disabledHistory[0] !== true ||
  inside.disabledHistory[1] !== false
) {
  throw new Error("fieldset disabled state was not reflected");
}

inside.internals.setValidity({ valueMissing: true }, "required");
if (form.checkValidity() !== false) {
  throw new Error("custom element validity was not reflected by the form");
}
inside.internals.setValidity({});
if (form.checkValidity() !== true) {
  throw new Error("cleared custom element validity was not reflected");
}

form.reset();
if (inside.resetCount !== 1) {
  throw new Error("form reset callback was not invoked synchronously");
}
