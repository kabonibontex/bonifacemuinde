package com.portlink.backend.controller;

import com.portlink.backend.dto.ApiResponse;
import com.portlink.backend.dto.PaymentRequest;
import com.portlink.backend.dto.PaymentResponse;
import com.portlink.backend.model.Payment;
import com.portlink.backend.model.PaymentStatus;
import com.portlink.backend.repository.PaymentRepository;
import com.portlink.backend.service.PaymentService;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.*;

import jakarta.validation.Valid;
import java.util.Comparator;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.stream.Collectors;

@RestController
@RequestMapping("/api/payments")
@CrossOrigin(origins = "*")
@RequiredArgsConstructor
@Slf4j
public class PaymentController {

    private final PaymentService paymentService;
    private final PaymentRepository paymentRepository;

    @PostMapping("/initiate")
    public ResponseEntity<?> initiatePayment(@Valid @RequestBody PaymentRequest request,
                                            Authentication authentication) {
        String customerId = (String) authentication.getCredentials();
        try {
            Payment payment = paymentService.initiatePayment(
                request.getShipmentId(),
                customerId,
                request.getAmount(),
                request.getPhoneNumber()
            );
            
            PaymentResponse response = new PaymentResponse();
            response.setPaymentId(payment.getPaymentId());
            response.setShipmentId(payment.getShipmentId());
            response.setAmount(payment.getAmount());
            response.setPhoneNumber(payment.getPhoneNumber());
            response.setStatus(payment.getStatus());
            response.setPaymentDate(payment.getPaymentDate());
            response.setMessage(payment.getStatus() == PaymentStatus.COMPLETED
                    ? "Payment already completed for this shipment"
                    : "STK Push sent to your phone. Please enter PIN to complete payment.");
            
            return ResponseEntity.ok(ApiResponse.success("Payment initiated", response));
        } catch (Exception e) {
            String message = e.getMessage() == null || e.getMessage().isBlank()
                ? "Payment initiation failed"
                : e.getMessage();
            return ResponseEntity.badRequest().body(ApiResponse.error(message));
        }
    }

    @PostMapping("/mpesa-callback")
    public ResponseEntity<?> mpesaCallback(@RequestBody Map<String, Object> callbackData) {
        try {
            log.info("M-Pesa callback received: {}", callbackData);
            // Extract M-Pesa callback data
            Map<String, Object> body = asMap(callbackData.get("Body"));
            Map<String, Object> stkCallback = asMap(body.get("stkCallback"));
            
            String resultCode = stkCallback.get("ResultCode").toString();
            String resultDesc = stkCallback.get("ResultDesc").toString();
            String checkoutRequestId = String.valueOf(stkCallback.getOrDefault("CheckoutRequestID", ""));
            log.info("M-Pesa callback parsed: resultCode={}, resultDesc={}, checkoutRequestId={}",
                    resultCode, resultDesc, checkoutRequestId);
            
            if ("0".equals(resultCode)) {
                // Payment successful
                Map<String, Object> callbackMetadata = asMap(stkCallback.get("CallbackMetadata"));
                List<Map<String, Object>> items = asListOfMaps(callbackMetadata.get("Item"));
                
                String mpesaReceiptNumber = "";
                
                for (Map<String, Object> item : items) {
                    String name = (String) item.get("Name");
                    if ("MpesaReceiptNumber".equals(name)) {
                        mpesaReceiptNumber = item.get("Value").toString();
                    }
                }
                log.info("M-Pesa payment success callback: checkoutRequestId={}, mpesaReceiptNumber={}",
                        checkoutRequestId, mpesaReceiptNumber);
                
                // Process successful payment
                paymentService.confirmPayment(mpesaReceiptNumber, checkoutRequestId);
                log.info("Payment marked COMPLETED for checkoutRequestId={}", checkoutRequestId);
                
                Map<String, Object> response = new HashMap<>();
                response.put("ResultCode", 0);
                response.put("ResultDesc", "Success");
                
                return ResponseEntity.ok(response);
            } else {
                // Payment failed
                log.warn("M-Pesa payment failed callback: checkoutRequestId={}, resultCode={}, resultDesc={}",
                        checkoutRequestId, resultCode, resultDesc);
                try {
                    paymentService.markPaymentFailed(checkoutRequestId, resultDesc);
                } catch (Exception ex) {
                    log.error("Failed to mark payment as FAILED for checkoutRequestId={}", checkoutRequestId, ex);
                }
                Map<String, Object> response = new HashMap<>();
                response.put("ResultCode", resultCode);
                response.put("ResultDesc", resultDesc);
                
                return ResponseEntity.ok(response);
            }
        } catch (Exception e) {
            log.error("Error processing M-Pesa callback", e);
            Map<String, Object> response = new HashMap<>();
            response.put("ResultCode", 1);
            response.put("ResultDesc", "Error processing callback");
            return ResponseEntity.ok(response);
        }
    }

    private Map<String, Object> asMap(Object value) {
        if (value instanceof Map<?, ?> rawMap) {
            Map<String, Object> map = new HashMap<>();
            for (Map.Entry<?, ?> entry : rawMap.entrySet()) {
                if (entry.getKey() instanceof String key) {
                    map.put(key, entry.getValue());
                }
            }
            return map;
        }
        return new HashMap<>();
    }

    private List<Map<String, Object>> asListOfMaps(Object value) {
        if (!(value instanceof List<?> rawList)) {
            return List.of();
        }
        List<Map<String, Object>> result = new java.util.ArrayList<>();
        for (Object item : rawList) {
            if (item instanceof Map<?, ?> rawItem) {
                Map<String, Object> mappedItem = new HashMap<>();
                for (Map.Entry<?, ?> entry : rawItem.entrySet()) {
                    if (entry.getKey() instanceof String key) {
                        mappedItem.put(key, entry.getValue());
                    }
                }
                result.add(mappedItem);
            }
        }
        return result;
    }

    @GetMapping("/shipment/{shipmentId}")
    public ResponseEntity<?> getPaymentByShipment(@PathVariable String shipmentId) {
        Payment payment = paymentService.getPaymentByShipment(shipmentId);
        return ResponseEntity.ok(ApiResponse.success("Payment retrieved", payment));
    }

    @GetMapping("/customer")
    public ResponseEntity<?> getCustomerPayments(Authentication authentication) {
        String customerId = (String) authentication.getCredentials();
        List<Payment> payments = paymentRepository.findByCustomerId(customerId).stream()
                .collect(Collectors.groupingBy(Payment::getShipmentId))
                .values().stream()
                .map(group -> group.stream()
                        .max(Comparator.comparing(Payment::getPaymentDate, Comparator.nullsLast(Comparator.naturalOrder())))
                        .orElse(null))
                .filter(p -> p != null)
                .toList();
        return ResponseEntity.ok(ApiResponse.success("Payments retrieved", payments));
    }

    @PostMapping("/driver-payment")
    public ResponseEntity<?> addDriverPayment(@RequestParam String driverId,
                                              @RequestParam double amount,
                                              @RequestParam String shipmentId) {
        Payment payment = paymentService.addDriverPayment(driverId, amount, shipmentId);
        return ResponseEntity.ok(ApiResponse.success("Driver payment added", payment));
    }
}
