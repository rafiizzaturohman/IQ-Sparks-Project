#include <ESP8266WiFi.h>
#include <ESP8266WebServer.h>
#include <ArduinoJson.h>
#include <DHT.h>

#define DHTPIN D4       // Pin DATA DHT22 di D4 (GPIO 2)
#define DHTTYPE DHT22   // Tipe sensor DHT22
#define LED_PIN D1      // Pin LED di D1 (GPIO 5)
#define BUZZER_PIN D2   // Pin Buzzer di D2 (GPIO 4)

DHT dht(DHTPIN, DHTTYPE);
ESP8266WebServer server(80);

const char* ssid = "ACCESS POINT QINTHARA 4G";
const char* password = "qinthara100@sukses";

const float SUHU_BATAS = 30.0;              // Batas suhu alarm (°C)
const unsigned long beepOnDuration = 200;   // Durasi buzzer bunyi (ms)
const unsigned long beepOffDuration = 600;  // Durasi jeda senyap antar bunyi (ms)

float temperature = NAN;
float humidity = NAN;
bool alarmAktif = false;
bool buzzerState = false;

unsigned long lastSensorRead = 0;
const unsigned long sensorInterval = 2000;

unsigned long lastBeep = 0;

void handleSensor() {
  server.sendHeader("Access-Control-Allow-Origin", "*");
  server.sendHeader("Access-Control-Allow-Methods", "GET, OPTIONS");
  server.sendHeader("Access-Control-Allow-Headers", "Content-Type");

  JsonDocument doc;

  if (isnan(temperature) || isnan(humidity)) {
    doc["status"] = "error";
    doc["message"] = "Undetected DHT";
    doc["temperature"] = nullptr;
    doc["humidity"] = nullptr;
  } else {
    doc["status"] = "ok";
    doc["temperature"] = temperature;
    doc["humidity"] = humidity;
  }

  doc["alarm"] = alarmAktif;

  String jsonString;
  serializeJson(doc, jsonString);
  server.send(200, "application/json", jsonString);
}

void handleOptions() {
  server.sendHeader("Access-Control-Allow-Origin", "*");
  server.sendHeader("Access-Control-Allow-Methods", "GET, OPTIONS");
  server.sendHeader("Access-Control-Allow-Headers", "Content-Type");
  server.send(204);
}

void setup() {
  Serial.begin(115200);

  pinMode(LED_PIN, OUTPUT);
  pinMode(BUZZER_PIN, OUTPUT);
  digitalWrite(LED_PIN, LOW);
  digitalWrite(BUZZER_PIN, LOW);

  dht.begin();
  Serial.println("\nMemulai DHT22 + LED + Buzzer...");

  WiFi.mode(WIFI_STA);
  WiFi.begin(ssid, password);
  Serial.print("Connecting");

  unsigned long startAttempt = millis();
  while (WiFi.status() != WL_CONNECTED && millis() - startAttempt < 20000) {
    delay(500);
    Serial.print(".");
  }

  if (WiFi.status() == WL_CONNECTED) {
    Serial.println("\nWiFi Connected!");
    Serial.print("IP Address: ");
    Serial.println(WiFi.localIP());
  } else {
    Serial.println("\nGagal konek WiFi. Cek SSID 2.4 GHz & password.");
  }

  server.on("/sensor", HTTP_GET, handleSensor);
  server.on("/sensor", HTTP_OPTIONS, handleOptions);
  server.begin();
  Serial.println("Server aktif di /sensor");
}

void loop() {
  server.handleClient();
  unsigned long now = millis();

  if (now - lastSensorRead >= sensorInterval) {
    lastSensorRead = now;
    float h = dht.readHumidity();
    float t = dht.readTemperature();

    if (isnan(t) || isnan(h)) {
      Serial.println("Undetected DHT");
      temperature = NAN;
      humidity = NAN;
      alarmAktif = false;
    } else {
      temperature = t;
      humidity = h;
      alarmAktif = (temperature > SUHU_BATAS);

      Serial.print("Temperature: ");
      Serial.print(temperature);
      Serial.print(" °C | Humidity: ");
      Serial.print(humidity);
      Serial.println(" %");
    }
  }

  if (alarmAktif) {
    digitalWrite(LED_PIN, HIGH);

    unsigned long currentInterval = buzzerState ? beepOnDuration : beepOffDuration;
    if (now - lastBeep >= currentInterval) {
      lastBeep = now;
      buzzerState = !buzzerState;

      if (buzzerState) {
        tone(BUZZER_PIN, 1200);
      } else {
        noTone(BUZZER_PIN);
        digitalWrite(BUZZER_PIN, LOW);
      }
    }
  } else {
    buzzerState = false;
    lastBeep = now;
    digitalWrite(LED_PIN, LOW);
    noTone(BUZZER_PIN);
    digitalWrite(BUZZER_PIN, LOW);
  }
}