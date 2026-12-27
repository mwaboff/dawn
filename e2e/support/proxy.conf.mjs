/** As in production, the app and the server have one address. */
export default { '/api': { target: `http://127.0.0.1:${process.env.E2E_CORE_PORT}` } };
