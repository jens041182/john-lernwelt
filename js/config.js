// Firebase-Zugangsdaten für den geräteübergreifenden Fortschritt.
// Diese Werte sind für Web-Apps öffentlich gedacht; geschützt wird die
// Datenbank über die Sicherheitsregeln (siehe firestore.rules).
// Solange apiKey leer ist, speichert die App nur auf dem Gerät.
export const firebaseConfig = {
  apiKey: "AIzaSyArqSBif2Z7hTyGey6JhVgGqJQgDkk9l2k",
  authDomain: "johns-lernwelt-f3ecc.firebaseapp.com",
  projectId: "johns-lernwelt-f3ecc",
  storageBucket: "johns-lernwelt-f3ecc.firebasestorage.app",
  messagingSenderId: "910307207084",
  appId: "1:910307207084:web:2c1f4bf98534d8dcd93c09",
  // Realtime Database (wird statt Firestore genutzt, weil der Kinderfilter
  // auf dem Fire-Tablet firestore.googleapis.com blockiert)
  databaseURL: "https://johns-lernwelt-f3ecc-default-rtdb.europe-west1.firebasedatabase.app",
};

// Spielstand-Speicher in einem privaten GitHub-Repository (wird vor Firebase genutzt,
// weil der Amazon-Kinderfilter Firebase blockiert, GitHub aber durchlässt).
export const githubData = {
  owner: "jens041182",
  repo: "john-lernwelt-daten",
  branch: "main",
  path: "spielstand.json",
};
