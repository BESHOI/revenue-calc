import type { CertInsert, CertSelect } from "@revenue-calc/db/schema/certs";

const store: CertSelect[] = [];

export const certRepository = {
  create: async (data: CertInsert): Promise<CertSelect> => {
    const cert: CertSelect = {
      id: crypto.randomUUID(),
      userId: "mock-user",
      amount: data.amount,
      currency: data.currency,
      createdAt: new Date(),
      updatedAt: new Date(),
    };
    store.push(cert);
    return cert;
  },
  findAll: async (): Promise<CertSelect[]> => store,
};
