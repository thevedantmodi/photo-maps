import assert from "node:assert/strict";
import { test } from "node:test";

import { placeLabel } from "./mapboxGeocode";

const country = (text: string, short_code: string) => ({ id: "country.1", text, short_code });
const region = (text: string) => ({ id: "region.1", text });

test("US places take their state, the rest their country", () => {
  assert.equal(
    placeLabel({ text: "Burlington", context: [region("Vermont"), country("United States", "us")] }),
    "Burlington, Vermont",
  );
  assert.equal(
    placeLabel({ text: "Mumbai", context: [region("Maharashtra"), country("India", "in")] }),
    "Mumbai, India",
  );
  assert.equal(
    placeLabel({ text: "Shanghai", context: [country("People's Republic of China", "cn")] }),
    "Shanghai, China",
  );
});

test("a place that is its own country is named once", () => {
  assert.equal(placeLabel({ text: "Hong Kong" }), "Hong Kong");
});
