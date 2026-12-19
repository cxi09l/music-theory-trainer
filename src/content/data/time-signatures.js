/* content/data/time-signatures.js - the time signatures and their
 * classifications. The stage each belongs to is in MTT.curriculum.WRITTEN_SCOPE.
 */
(function (global) {
  "use strict";

  const P = global.MTT.contentParts;

  const TIMES = [
    { sig: "2/4", cat: "simple duple", why: "two crotchet beats, each dividing into two" },
    { sig: "3/4", cat: "simple triple", why: "three crotchet beats, each dividing into two" },
    { sig: "4/4", cat: "simple quadruple", why: "four crotchet beats" },
    { sig: "3/8", cat: "simple triple", why: "three quaver beats" },
    { sig: "2/2", cat: "simple duple", why: "two minim beats" },
    { sig: "3/2", cat: "simple triple", why: "three minim beats" },
    { sig: "4/2", cat: "simple quadruple", why: "four minim beats" },
    { sig: "6/8", cat: "compound duple", why: "six quavers grouping into two dotted-crotchet beats" },
    { sig: "9/8", cat: "compound triple", why: "nine quavers grouping into three dotted-crotchet beats" },
    { sig: "12/8", cat: "compound quadruple", why: "twelve quavers grouping into four dotted-crotchet beats" },
    { sig: "6/4", cat: "compound duple", why: "six crotchets grouping into two dotted-minim beats" },
    { sig: "9/4", cat: "compound triple", why: "nine crotchets grouping into three dotted-minim beats" },
    { sig: "4/8", cat: "simple quadruple", why: "four quaver beats" },
    { sig: "6/16", cat: "compound duple", why: "six semiquavers grouping into two dotted-quaver beats" },
    { sig: "9/16", cat: "compound triple", why: "nine semiquavers grouping into three dotted-quaver beats" },
    { sig: "12/16", cat: "compound quadruple", why: "twelve semiquavers grouping into four dotted-quaver beats" },
  ];

  const api = { TIMES };

  Object.assign(P.data, api);
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
