package com.portlink.backend.dto;

import lombok.Builder;
import lombok.Data;

import java.util.Map;

@Data
@Builder
public class StatisticsResponse {
    private long totalShipments;
    private long activeDrivers;
    private long activeTrucks;
    private double onTimeDelivery;
    private long pendingShipments;
    private long inTransitShipments;
    private long deliveredShipments;
    private double totalRevenue;
    private Map<String, Long> shipmentsByStatus;
    private Map<String, Double> revenueByMonth;
}
