import { describe, expect, test } from "bun:test";
import { proposeClients, proposeJobs } from "./firstload";

const jobs = [
  {
    id: "j1",
    name: "322 Edgeland",
    address: "322 Edgeland Blvd, Winnipeg",
    companycam_project_id: null,
  },
  {
    id: "j2",
    name: "Hyatt Centric 325 Broadway",
    address: "325 Broadway, Winnipeg",
    companycam_project_id: null,
  },
  { id: "j3", name: "Test Take Off", address: null, companycam_project_id: "119482638" },
];

describe("proposeJobs", () => {
  test("a CompanyCam project already linked is shown as linked and not offered", () => {
    const [r] = proposeJobs(
      [{ id: "119482638", name: "Test Take Off", address: "Winnipeg, MB" }],
      jobs,
    );
    expect(r).toMatchObject({ ccId: "119482638", linkedTo: { id: "j3" }, suggest: null });
  });
  test("a close name and address suggest the job", () => {
    const [r] = proposeJobs(
      [{ id: "1", name: "Edgeland 322", address: "322 Edgeland Blvd, Winnipeg MB" }],
      jobs,
    );
    expect(r?.suggest?.id).toBe("j1");
    expect(r?.suggest?.score).toBeGreaterThanOrEqual(60);
  });
  test("a job already linked to another CompanyCam project is not suggested", () => {
    const [r] = proposeJobs([{ id: "9", name: "Test Take Off copy", address: "" }], jobs);
    expect(r?.suggest).toBeNull();
  });
  test("the same street address is enough, whatever the project is called", () => {
    const [r] = proposeJobs(
      [{ id: "3", name: "David Nemy", address: "322 Edgeland Blvd, Winnipeg, MB, R3P 0A1" }],
      [
        {
          id: "j9",
          name: "322 Edgeland",
          address: "322 Edgeland, Winnipeg, MB",
          companycam_project_id: null,
        },
      ],
    );
    expect(r?.suggest?.id).toBe("j9");
  });
  test("a weak match suggests nothing", () => {
    const [r] = proposeJobs(
      [{ id: "2", name: "321 McDermot Towers", address: "321 McDermot Ave" }],
      jobs,
    );
    expect(r?.suggest).toBeNull();
  });
  test("one job is suggested for only its best CompanyCam project", () => {
    const rows = proposeJobs(
      [
        { id: "a", name: "Hyatt Centric", address: "325 Broadway" },
        { id: "b", name: "Hyatt Centric 325 Broadway", address: "325 Broadway, Winnipeg" },
      ],
      jobs,
    );
    expect(rows.find((r) => r.ccId === "b")?.suggest?.id).toBe("j2");
    expect(rows.find((r) => r.ccId === "a")?.suggest).toBeNull();
  });
});

describe("proposeClients", () => {
  const clients = [
    { id: "c1", name: "David Nemy", email: "dnemy600@gmail.com" },
    { id: "c2", name: "Bradford Reno", email: null },
  ];
  test("same email matches the client", () => {
    const [r] = proposeClients(
      [{ id: "105180", name: "Dave N.", email: "DNEMY600@gmail.com", phone: null, address: "" }],
      clients,
    );
    expect(r?.match?.id).toBe("c1");
  });
  test("same name matches the client", () => {
    const [r] = proposeClients(
      [{ id: "7", name: "bradford  reno", email: null, phone: null, address: "" }],
      clients,
    );
    expect(r?.match?.id).toBe("c2");
  });
  test("an unknown customer is offered as a new client", () => {
    const [r] = proposeClients(
      [{ id: "8", name: "Prairie Homes", email: "x@y.ca", phone: "204", address: "1 Main" }],
      clients,
    );
    expect(r?.match).toBeNull();
  });
});
