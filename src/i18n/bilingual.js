const { regionalTranslation } = require("./regional");

function bilingual(text, language) {
  const translation = regionalTranslation(text, language);
  return translation ? `${text} / ${translation}` : text;
}

module.exports = { bilingual };
