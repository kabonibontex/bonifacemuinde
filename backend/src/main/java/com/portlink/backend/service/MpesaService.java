package com.portlink.backend.service;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.core.type.TypeReference;
import lombok.RequiredArgsConstructor;
import okhttp3.*;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;

import java.util.Base64;
import java.util.HashMap;
import java.util.Map;

@Service
@RequiredArgsConstructor
public class MpesaService {
    
    @Value("${mpesa.consumer.key}")
    private String consumerKey;
    
    @Value("${mpesa.consumer.secret}")
    private String consumerSecret;
    
    @Value("${mpesa.passkey}")
    private String passkey;
    
    @Value("${mpesa.shortcode}")
    private String shortcode;
    
    @Value("${mpesa.base.url}")
    private String baseUrl;

    @Value("${mpesa.callback.url}")
    private String callbackUrl;
    
    private final OkHttpClient client = new OkHttpClient();
    private final ObjectMapper objectMapper = new ObjectMapper();
    private volatile String cachedAccessToken;
    private volatile long cachedAccessTokenExpiryEpochMs;
    
    public String getAccessToken() throws Exception {
        validateConfig();
        long now = System.currentTimeMillis();
        if (cachedAccessToken != null && now < cachedAccessTokenExpiryEpochMs) {
            return cachedAccessToken;
        }

        String credentials = consumerKey + ":" + consumerSecret;
        String encodedCredentials = Base64.getEncoder().encodeToString(credentials.getBytes());
        synchronized (this) {
            now = System.currentTimeMillis();
            if (cachedAccessToken != null && now < cachedAccessTokenExpiryEpochMs) {
                return cachedAccessToken;
            }

            Request request = new Request.Builder()
                .url(baseUrl + "/oauth/v1/generate?grant_type=client_credentials")
                .header("Authorization", "Basic " + encodedCredentials)
                .header("Accept", "application/json")
                .header("User-Agent", "PortLink/1.0")
                .build();

            try (Response response = client.newCall(request).execute()) {
                okhttp3.ResponseBody body = response.body();
                if (body == null) {
                    throw new Exception("Empty response body from token request");
                }
                String responseBody = body.string();
                if (!response.isSuccessful()) {
                    throw new Exception("M-Pesa token request failed (" + response.code() + "): " + summarize(responseBody));
                }
                if (responseBody == null || responseBody.isBlank()) {
                    throw new Exception("M-Pesa token request returned empty response");
                }

                Map<String, Object> map = objectMapper.readValue(responseBody, new TypeReference<Map<String, Object>>(){});
                String token = (String) map.get("access_token");
                if (token == null || token.isBlank()) {
                    throw new Exception("M-Pesa token missing in response: " + summarize(responseBody));
                }
                int expiresInSeconds = parseExpiresInSeconds(map.get("expires_in"));
                long safeLifetime = Math.max(60, expiresInSeconds - 60);
                cachedAccessToken = token;
                cachedAccessTokenExpiryEpochMs = System.currentTimeMillis() + (safeLifetime * 1000L);
                return token;
            }
        }
    }
    
    public String stkPush(String phoneNumber, double amount, String accountReference, 
                          String transactionDesc) throws Exception {
        
        String accessToken = getAccessToken();
        
        String timestamp = getTimestamp();
        String businessShortCode = shortcode;
        String password = Base64.getEncoder().encodeToString(
            (businessShortCode + passkey + timestamp).getBytes()
        );
        
        Map<String, Object> requestMap = new HashMap<>();
        requestMap.put("BusinessShortCode", businessShortCode);
        requestMap.put("Password", password);
        requestMap.put("Timestamp", timestamp);
        requestMap.put("TransactionType", "CustomerPayBillOnline");
        requestMap.put("Amount", String.format("%.0f", amount));
        requestMap.put("PartyA", phoneNumber);
        requestMap.put("PartyB", businessShortCode);
        requestMap.put("PhoneNumber", phoneNumber);
        requestMap.put("CallBackURL", callbackUrl);
        requestMap.put("AccountReference", accountReference);
        requestMap.put("TransactionDesc", transactionDesc);
        
        String jsonBody = objectMapper.writeValueAsString(requestMap);
        
        Request request = new Request.Builder()
            .url(baseUrl + "/mpesa/stkpush/v1/processrequest")
            .header("Authorization", "Bearer " + accessToken)
            .header("Accept", "application/json")
            .header("User-Agent", "PortLink/1.0")
            .post(RequestBody.create(jsonBody, MediaType.parse("application/json")))
            .build();
        
        try (Response response = client.newCall(request).execute()) {
            okhttp3.ResponseBody body = response.body();
            if (body == null) {
                throw new Exception("Empty response body from STK Push request");
            }
            String responseBody = body.string();
            if (!response.isSuccessful()) {
                throw new Exception("M-Pesa STK Push failed (" + response.code() + "): " + summarize(responseBody));
            }
            if (responseBody == null || responseBody.isBlank()) {
                throw new Exception("M-Pesa STK Push returned empty response");
            }
            return responseBody;
        }
    }

    public Map<String, Object> stkQuery(String checkoutRequestId) throws Exception {
        String accessToken = getAccessToken();
        String timestamp = getTimestamp();
        String businessShortCode = shortcode;
        String password = Base64.getEncoder().encodeToString(
            (businessShortCode + passkey + timestamp).getBytes()
        );

        Map<String, Object> requestMap = new HashMap<>();
        requestMap.put("BusinessShortCode", businessShortCode);
        requestMap.put("Password", password);
        requestMap.put("Timestamp", timestamp);
        requestMap.put("CheckoutRequestID", checkoutRequestId);

        String jsonBody = objectMapper.writeValueAsString(requestMap);

        Request request = new Request.Builder()
            .url(baseUrl + "/mpesa/stkpushquery/v1/query")
            .header("Authorization", "Bearer " + accessToken)
            .header("Accept", "application/json")
            .header("User-Agent", "PortLink/1.0")
            .post(RequestBody.create(jsonBody, MediaType.parse("application/json")))
            .build();

        try (Response response = client.newCall(request).execute()) {
            okhttp3.ResponseBody body = response.body();
            if (body == null) {
                throw new Exception("Empty response body from STK query request");
            }
            String responseBody = body.string();
            if (!response.isSuccessful()) {
                throw new Exception("M-Pesa STK Query failed (" + response.code() + "): " + summarize(responseBody));
            }
            if (responseBody == null || responseBody.isBlank()) {
                throw new Exception("M-Pesa STK Query returned empty response");
            }
            return objectMapper.readValue(responseBody, new TypeReference<Map<String, Object>>() {});
        }
    }

    private void validateConfig() throws Exception {
        if (isPlaceholderValue(consumerKey) || isPlaceholderValue(consumerSecret) || isPlaceholderValue(passkey)) {
            throw new Exception("M-Pesa is not configured. Set valid Daraja credentials in backend application.properties");
        }
    }

    private boolean isPlaceholderValue(String value) {
        if (value == null || value.isBlank()) return true;
        String normalized = value.trim().toLowerCase();
        return normalized.startsWith("your_") || normalized.contains("consumer_key")
                || normalized.contains("consumer_secret") || normalized.contains("passkey");
    }

    private String summarize(String text) {
        if (text == null) return "";
        String compact = text.replaceAll("\\s+", " ").trim();
        return compact.length() > 180 ? compact.substring(0, 180) + "..." : compact;
    }

    private int parseExpiresInSeconds(Object value) {
        if (value == null) {
            return 3600;
        }
        try {
            return Integer.parseInt(String.valueOf(value));
        } catch (NumberFormatException ex) {
            return 3600;
        }
    }
    
    private String getTimestamp() {
        return new java.text.SimpleDateFormat("yyyyMMddHHmmss")
            .format(new java.util.Date());
    }
}
