export default {
    location: process.env.LOCATION,
    database: process.env.DATABASE || "(default)",
    collection: process.env.COLLECTION || "messages",
    msg91: {
        authKey: process.env.AUTH_KEY
    }
};