package com.portlink.backend.service;

import com.portlink.backend.util.TimeUtil;
import com.portlink.backend.model.UnlockCode;
import com.portlink.backend.util.TimeUtil;
import com.portlink.backend.repository.UnlockCodeRepository;
import com.portlink.backend.util.TimeUtil;
import lombok.RequiredArgsConstructor;
import com.portlink.backend.util.TimeUtil;
import org.springframework.stereotype.Service;
import com.portlink.backend.util.TimeUtil;
import java.security.SecureRandom;
import com.portlink.backend.util.TimeUtil;
import java.time.LocalDateTime;
import com.portlink.backend.util.TimeUtil;
import java.util.UUID;

@Service
@RequiredArgsConstructor
public class UnlockCodeService {
    
    private final UnlockCodeRepository unlockCodeRepository;
    
    public String generateUnlockCode(String shipmentId, String adminName, String customerName) {
        UnlockCode unlockCode = unlockCodeRepository.findByShipmentId(shipmentId)
                .orElseGet(UnlockCode::new);
        if (unlockCode.getCode() != null && !unlockCode.getCode().isBlank()) {
            throw new IllegalStateException("Unlock code exists");
        }
        if (unlockCode.getCodeId() == null || unlockCode.getCodeId().isBlank()) {
            unlockCode.setCodeId("CODE-" + UUID.randomUUID().toString().substring(0, 8));
        }

        LocalDateTime now = TimeUtil.now();
        LocalDateTime validUntil = now.plusHours(48);

        unlockCode.setShipmentId(shipmentId);
        unlockCode.setCode(generateSecureCode());
        unlockCode.setAdminName(adminName);
        unlockCode.setCustomerName(customerName);
        unlockCode.setGeneratedBy(adminName);
        unlockCode.setGeneratedAt(now);
        unlockCode.setExpiresAt(validUntil);
        unlockCode.setValidUntil(validUntil);
        unlockCode.setUsedAt(null);
        unlockCode.setUsedBy(null);
        unlockCode.setValid(true);
        
        unlockCodeRepository.save(unlockCode);
        return unlockCode.getCode();
    }
    
    public boolean verifyUnlockCode(String shipmentId, String code) {
        UnlockCode unlockCode = unlockCodeRepository.findByShipmentId(shipmentId)
            .orElse(null);
        
        if (unlockCode == null) return false;
        
        LocalDateTime expiry = unlockCode.getValidUntil() != null
                ? unlockCode.getValidUntil()
                : unlockCode.getExpiresAt();
        boolean isValid = unlockCode.isValid() &&
                unlockCode.getCode().equals(code) &&
                expiry != null &&
                expiry.isAfter(TimeUtil.now()) &&
                unlockCode.getUsedAt() == null;
        
        if (isValid) {
            unlockCode.setUsedAt(TimeUtil.now());
            unlockCode.setValid(false);
            unlockCodeRepository.save(unlockCode);
        }
        
        return isValid;
    }
    
    private String generateSecureCode() {
        SecureRandom random = new SecureRandom();
        StringBuilder code = new StringBuilder(12);
        
        for (int i = 0; i < 12; i++) {
            code.append(random.nextInt(10));
        }
        
        return code.toString();
    }
}


