import crypto from "node:crypto";
export { hash, verify } from "@node-rs/argon2"; // Argon2id par défaut
const ALPHABET = "abcdefghjkmnpqrstuvwxyzABCDEFGHJKMNPQRSTUVWXYZ23456789";
export const temporaryPassword = () => Array.from({ length: 12 }, () => ALPHABET[crypto.randomInt(ALPHABET.length)]).join("");
