import * as admin from "firebase-admin";
import { FieldValue, getFirestore } from "firebase-admin/firestore";
import * as logger from "firebase-functions/logger";
import { onDocumentWritten } from "firebase-functions/v2/firestore";
import msg91 from 'msg91';
import config from './config';

let sms: any;
let db: admin.firestore.Firestore;
let initialized = false;

interface Msg {
    id?: string;
    flowId?: string;
    mobile?: string;
    vars?: { [key: string]: string; };
    delivery: {
        startTime: FirebaseFirestore.Timestamp;
        endTime?: FirebaseFirestore.Timestamp;
        status: "PENDING" | "RETRY" | "SUCCESS" | "ERROR";
        attempts: number;
        error?: string;
    };
}


function initialize() {
    if (initialized === true) return;
    initialized = true;
    logger.log(`Initializing Firebase admin`);
    admin.initializeApp();
    db = getFirestore(config.database);
    logger.log(`Initializing Firestore (database: ${config.database})`);
    logger.log(`Initializing MSG91`);
    msg91.initialize({
        authKey: config.msg91.authKey as any,
        pluginsource: "1400"
    });
    logger.log(`Initializing MSG91 SMS`);
    sms = msg91.getSMS();
}

async function processWrite(change: { before: FirebaseFirestore.DocumentSnapshot; after: FirebaseFirestore.DocumentSnapshot; }) {
    var defaultMsg: Msg = {
        delivery: {
            startTime: FieldValue.serverTimestamp() as FirebaseFirestore.Timestamp,
            // endTime: admin.firestore.FieldValue.serverTimestamp() as FirebaseFirestore.Timestamp,
            status: "PENDING",
            attempts: 0
        }
    };
    let msgRef = change.after?.ref;
    let msg: Msg = { ...defaultMsg, ...change.after.data() };
    msg.delivery.attempts += 1;
    let status = msg?.delivery?.status;
    switch (status) {
        case "PENDING":
        case "RETRY":
            if (!msg?.flowId) {
                msg.delivery.status = "ERROR";
                msg.delivery.error = "flowId is required";
                break;
            }
            if (!msg?.mobile) {
                msg.delivery.status = "ERROR";
                msg.delivery.error = "mobile is required";
                break;
            }
            if (msg?.delivery?.attempts > 3) {
                break;
            }
            // Send SMS
            try {
                const result = await sms.send(msg.flowId, { mobile: msg?.mobile, ...msg?.vars });
                msg.id = result?.message;
                msg.delivery.status = "SUCCESS";
            } catch (error) {
                msg.delivery.status = "ERROR";
                msg.delivery.error = "" + error;
            }
            break;
        case "SUCCESS":
        case "ERROR":
            return null;
        default:
            logger.log("Invalid status");
            return null;
            break;

    }
    try {
        const update = await msgRef.update(msg as any);
        return update;

    } catch (error) {
        logger.error(error);
        return error;
    }


}

export const processMsg = onDocumentWritten(
    `${config.collection}/{messageId}`,
    async (event) => {
        // Log trigger so you can confirm in Cloud Logging that the function is invoked
        logger.info("processMsg triggered", {
            path: event.document,
            database: config.database,
            collection: config.collection,
        });
        initialize();
        try {
            const change = event.data;
            if (!change?.after?.exists) return null;
            return await processWrite(change);
        } catch (error) {
            logger.error(error as any);
            return null;
        }
    }
);
