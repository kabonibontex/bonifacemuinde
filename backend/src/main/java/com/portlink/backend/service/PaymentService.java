package com.portlink.backend.service;

import com.portlink.backend.util.TimeUtil;
import java.time.LocalDateTime;
import com.portlink.backend.util.TimeUtil;
import java.util.Comparator;
import com.portlink.backend.util.TimeUtil;
import java.util.UUID;
import com.portlink.backend.util.TimeUtil;
import java.util.Map;
import com.portlink.backend.util.TimeUtil;
import java.util.List;
import com.portlink.backend.util.TimeUtil;
import java.util.concurrent.ConcurrentHashMap;

import com.portlink.backend.util.TimeUtil;
import org.springframework.stereotype.Service;

import com.portlink.backend.util.TimeUtil;
import com.fasterxml.jackson.core.type.TypeReference;
import com.portlink.backend.util.TimeUtil;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.portlink.backend.util.TimeUtil;
import com.portlink.backend.model.Payment;
import com.portlink.backend.util.TimeUtil;
import com.portlink.backend.model.PaymentStatus;
import com.portlink.backend.util.TimeUtil;
import com.portlink.backend.model.Shipment;
import com.portlink.backend.util.TimeUtil;
import com.portlink.backend.repository.PaymentRepository;
import com.portlink.backend.util.TimeUtil;
import com.portlink.backend.repository.ShipmentRepository;

import com.portlink.backend.util.TimeUtil;
import lombok.RequiredArgsConstructor;
import com.portlink.backend.util.TimeUtil;
import lombok.extern.slf4j.Slf4j;

@Service
@RequiredArgsConstructor
@Slf4j
public class PaymentService {
    
    private final PaymentRepository paymentRepository;
    private final ShipmentRepository shipmentRepository;
    private final MpesaService mpesaService;
    private final ObjectMapper objectMapper = new ObjectMapper();
    private static final long STK_QUERY_MIN_INTERVAL_MS = 30_000L;
    private final ConcurrentHashMap<String, Long> lastStkQueryAt = new ConcurrentHashMap<>();
    
    public Payment initiatePayment(String shipmentId, String customerId, 
                                   double amount, String phoneNumber) throws Exception {
        Payment payment = findLatestPaymentByShipment(shipmentId);
        if (payment == null) {
            payment = new Payment();
            payment.setPaymentId("PAY-" + UUID.randomUUID().toString().substring(0, 8));
            payment.setShipmentId(shipmentId);
        }
        if (payment.getStatus() == PaymentStatus.COMPLETED) {
            return payment;
        }

        payment.setCustomerId(customerId);
        payment.setAmount(amount);
        payment.setPhoneNumber(phoneNumber);
        payment.setStatus(PaymentStatus.PENDING);
        payment.setPaymentDate(TimeUtil.now());
        payment.setCheckoutRequestId(null);
        payment.setMpesaReceiptNumber(null);
        payment.setTransactionDesc(null);
        payment = paymentRepository.save(payment);
        
        try {
            // Initiate Mpesa STK Push
            String stkResponse = mpesaService.stkPush(
                phoneNumber,
                amount,
                shipmentId,
                "Payment for shipment " + shipmentId
            );
            Map<String, Object> parsed = objectMapper.readValue(stkResponse, new TypeReference<Map<String, Object>>() {});
            String responseCode = String.valueOf(parsed.getOrDefault("ResponseCode", ""));
            log.info("M-Pesa STK response for shipmentId={}: {}", shipmentId, parsed);
            if (!"0".equals(responseCode)) {
                String responseDescription = String.valueOf(parsed.getOrDefault("ResponseDescription", "STK Push request was rejected"));
                throw new Exception(responseDescription);
            }
            String checkoutRequestId = String.valueOf(parsed.getOrDefault("CheckoutRequestID", ""));
            if (!checkoutRequestId.isBlank()) {
                payment.setCheckoutRequestId(checkoutRequestId);
            }
            paymentRepository.save(payment);
        } catch (Exception e) {
            payment.setStatus(PaymentStatus.FAILED);
            payment.setTransactionDesc("STK Push failed: " + e.getMessage());
            paymentRepository.save(payment);
            throw e;
        }
        
        return payment;
    }
    
    public Payment confirmPayment(String mpesaReceiptNumber, String reference) {
        Payment payment = paymentRepository.findByCheckoutRequestId(reference)
                .orElseGet(() -> {
                    List<Payment> byShipment = paymentRepository.findByShipmentIdOrderByPaymentDateDesc(reference);
                    return byShipment.isEmpty() ? null : byShipment.get(0);
                });
        if (payment == null) {
            throw new IllegalStateException("Payment not found for callback reference");
        }
        payment.setMpesaReceiptNumber(mpesaReceiptNumber);
        payment.setStatus(PaymentStatus.COMPLETED);
        payment.setPaymentDate(TimeUtil.now());
        Payment saved = paymentRepository.save(payment);

        // Keep shipment payment state in sync immediately after callback success.
        Shipment shipment = shipmentRepository.findByShipmentId(saved.getShipmentId());
        if (shipment != null && !shipment.isPaymentConfirmed()) {
            shipment.setPaymentConfirmed(true);
            shipmentRepository.save(shipment);
        }
        return saved;
    }

    public Payment markPaymentFailed(String reference, String failureReason) {
        Payment payment = paymentRepository.findByCheckoutRequestId(reference)
                .orElseGet(() -> {
                    List<Payment> byShipment = paymentRepository.findByShipmentIdOrderByPaymentDateDesc(reference);
                    return byShipment.isEmpty() ? null : byShipment.get(0);
                });
        if (payment == null) {
            throw new IllegalStateException("Payment not found for callback reference");
        }
        payment.setStatus(PaymentStatus.FAILED);
        payment.setTransactionDesc(failureReason);
        payment.setPaymentDate(TimeUtil.now());
        return paymentRepository.save(payment);
    }
    
    public Payment addDriverPayment(String driverId, double amount, String shipmentId) {
        Payment payment = new Payment();
        payment.setPaymentId("PAY-" + UUID.randomUUID().toString().substring(0, 8));
        payment.setDriverId(driverId);
        payment.setShipmentId(shipmentId);
        payment.setAmount(amount);
        payment.setStatus(PaymentStatus.COMPLETED);
        payment.setPaymentDate(TimeUtil.now());
        
        return paymentRepository.save(payment);
    }
    
    public Payment getPaymentByShipment(String shipmentId) {
        List<Payment> payments = paymentRepository.findByShipmentIdOrderByPaymentDateDesc(shipmentId);
        if (payments == null || payments.isEmpty()) {
            return null;
        }
        Payment selected = payments.stream()
                .filter(p -> p.getStatus() == PaymentStatus.COMPLETED)
                .max(Comparator.comparing(Payment::getPaymentDate, Comparator.nullsLast(Comparator.naturalOrder())))
                .orElse(payments.get(0));
        return reconcilePendingPayment(selected);
    }

    private Payment findLatestPaymentByShipment(String shipmentId) {
        List<Payment> payments = paymentRepository.findByShipmentIdOrderByPaymentDateDesc(shipmentId);
        if (payments == null || payments.isEmpty()) {
            return null;
        }
        return payments.get(0);
    }

    private Payment reconcilePendingPayment(Payment payment) {
        if (payment == null || payment.getStatus() != PaymentStatus.PENDING) {
            return payment;
        }
        if (payment.getCheckoutRequestId() == null || payment.getCheckoutRequestId().isBlank()) {
            return payment;
        }
        long now = System.currentTimeMillis();
        Long lastQuery = lastStkQueryAt.get(payment.getCheckoutRequestId());
        if (lastQuery != null && (now - lastQuery) < STK_QUERY_MIN_INTERVAL_MS) {
            return payment;
        }
        lastStkQueryAt.put(payment.getCheckoutRequestId(), now);

        try {
            Map<String, Object> query = mpesaService.stkQuery(payment.getCheckoutRequestId());
            String resultCode = String.valueOf(query.getOrDefault("ResultCode", ""));
            String resultDesc = String.valueOf(query.getOrDefault("ResultDesc", ""));
            log.info("M-Pesa STK query for checkoutRequestId={}: {}", payment.getCheckoutRequestId(), query);

            if ("0".equals(resultCode)) {
                payment.setStatus(PaymentStatus.COMPLETED);
                if (payment.getMpesaReceiptNumber() == null || payment.getMpesaReceiptNumber().isBlank()) {
                    Object receipt = query.get("MpesaReceiptNumber");
                    if (receipt != null) {
                        payment.setMpesaReceiptNumber(String.valueOf(receipt));
                    }
                }
                payment.setPaymentDate(TimeUtil.now());
                return paymentRepository.save(payment);
            }

            String lowerDesc = resultDesc.toLowerCase();
            if (lowerDesc.contains("cancel") || lowerDesc.contains("failed") || lowerDesc.contains("declined")
                    || lowerDesc.contains("timed out") || lowerDesc.contains("timeout")
                    || lowerDesc.contains("no response")) {
                payment.setStatus(PaymentStatus.FAILED);
                payment.setTransactionDesc(resultDesc);
                payment.setPaymentDate(TimeUtil.now());
                return paymentRepository.save(payment);
            }
        } catch (Exception ex) {
            log.warn("Failed to reconcile pending payment for checkoutRequestId={}: {}",
                    payment.getCheckoutRequestId(), ex.getMessage());
        }

        return payment;
    }
}


