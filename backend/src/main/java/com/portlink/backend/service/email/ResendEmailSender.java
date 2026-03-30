package com.portlink.backend.service.email;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;

import java.io.IOException;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;

@Component
public class ResendEmailSender implements EmailSender {

    private static final String API_URL = "https://api.resend.com/emails";
    private static final String USER_AGENT = "portlink-backend/1.0";

    private final HttpClient httpClient = HttpClient.newHttpClient();

    @Value("${resend.api-key:}")
    private String apiKey;

    @Value("${resend.from:}")
    private String fromEmail;

    public boolean isEnabled() {
        return apiKey != null && !apiKey.isBlank() && fromEmail != null && !fromEmail.isBlank();
    }

    @Override
    public void send(String toEmail, String subject, String body, String replyToEmail) {
        if (!isEnabled()) {
            throw new IllegalStateException("Resend is not configured (resend.api-key or resend.from missing).");
        }
        if (toEmail == null || toEmail.isBlank()) {
            return;
        }

        String payload = buildPayload(toEmail, subject, body, replyToEmail);
        HttpRequest request = HttpRequest.newBuilder()
                .uri(URI.create(API_URL))
                .header("Authorization", "Bearer " + apiKey.trim())
                .header("Content-Type", "application/json")
                .header("User-Agent", USER_AGENT)
                .POST(HttpRequest.BodyPublishers.ofString(payload, StandardCharsets.UTF_8))
                .build();

        try {
            HttpResponse<String> response = httpClient.send(request, HttpResponse.BodyHandlers.ofString());
            int status = response.statusCode();
            if (status < 200 || status >= 300) {
                throw new IllegalStateException("Resend email failed: HTTP " + status + " - " + response.body());
            }
        } catch (IOException | InterruptedException ex) {
            Thread.currentThread().interrupt();
            throw new IllegalStateException("Resend email failed: " + ex.getMessage(), ex);
        }
    }

    private String buildPayload(String toEmail, String subject, String body, String replyToEmail) {
        StringBuilder sb = new StringBuilder();
        sb.append("{");
        sb.append("\"from\":\"").append(escape(fromEmail)).append("\",");
        sb.append("\"to\":[\"").append(escape(toEmail)).append("\"],");
        sb.append("\"subject\":\"").append(escape(subject == null ? "" : subject)).append("\",");
        sb.append("\"text\":\"").append(escape(body == null ? "" : body)).append("\"");
        if (replyToEmail != null && !replyToEmail.isBlank() && !"-".equals(replyToEmail)) {
            sb.append(",\"reply_to\":\"").append(escape(replyToEmail)).append("\"");
        }
        sb.append("}");
        return sb.toString();
    }

    private String escape(String value) {
        if (value == null) {
            return "";
        }
        String escaped = value.replace("\\", "\\\\").replace("\"", "\\\"");
        escaped = escaped.replace("\r", "\\r").replace("\n", "\\n");
        return escaped;
    }
}
