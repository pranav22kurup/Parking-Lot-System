import app from "./app.js";

const port = process.env.PORT || 3000;

if (import.meta.url === `file://${process.argv[1]}`) {
  app.listen(port, () => {
    console.log(`Smart parking backend listening on port ${port}`);
  });
}
