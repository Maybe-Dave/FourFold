import { describe, expect, it } from "vitest";
import { searchNames } from "./name-search";

const people = [
  { id: "1", name: "Adébáyọ̀ Ọláṣeun" },
  { id: "2", name: "Balogun Fúnmiláyọ̀" },
  { id: "3", name: "Olayemi Tobi-Daniel" },
];
const find = (query: string) => searchNames(people, query).map(({ id }) => id);

describe("name search", () => {
  it("needs no accents or capitals", () => {
    expect(find("adebayo")).toEqual(["1"]);
    expect(find("FUNMI")).toEqual(["2"]);
    expect(find("ọláṣ")).toEqual(["1"]);
  });

  it("finds any part of a name, in any order", () => {
    expect(find("layo")).toEqual(["2"]);
    expect(find("tobi olay")).toEqual(["3"]);
    expect(find("olaseun ade")).toEqual(["1"]);
    expect(find("tobi daniel")).toEqual(["3"]);
  });

  it("finds nobody for a name that is not listed", () => {
    expect(find("zzz")).toEqual([]);
    expect(find("tobi ade")).toEqual([]);
  });
});
