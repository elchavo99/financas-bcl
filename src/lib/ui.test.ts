import { describe, it, expect } from "vitest";
import { dm, isoDe, mascaraData } from "./ui";

describe("datas em dd/mm/aaaa", () => {
  it("mostra e lê", () => { expect(dm("2027-01-05")).toBe("05/01/2027"); expect(isoDe("05/01/2027")).toBe("2027-01-05"); });
  it("põe as barras enquanto digita", () => { expect(["0", "05", "050", "05012", "05012027"].map(mascaraData)).toEqual(["0", "05", "05/0", "05/01/2", "05/01/2027"]); });
  it("recusa data incompleta ou que não existe", () => { expect(["05/01", "31/02/2027", "12/22/2026", ""].map(isoDe)).toEqual(["", "", "", ""]); });
});
