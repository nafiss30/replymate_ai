import { hashPassword } from "@/lib/auth";

const password = process.argv[2];
if (!password || password.length < 8) {
  console.error("Usage: npm run auth:hash-password -- <password-with-at-least-8-characters>");
  process.exitCode = 1;
} else {
  hashPassword(password)
    .then(hash => console.log(hash))
    .catch(error => {
      console.error("Could not hash the password:", error);
      process.exitCode = 1;
    });
}
