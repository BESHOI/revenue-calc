import { factory } from "../../factory";

const user = factory.createApp().get("/me", (c) => c.json({ session: c.get("session"), user: c.get("user") }));

export default user;
